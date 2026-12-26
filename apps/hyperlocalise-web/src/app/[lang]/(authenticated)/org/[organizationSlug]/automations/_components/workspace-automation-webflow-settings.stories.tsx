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

import { createWebflowMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms-msw-handlers";
import { webflowConnectionFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useWebflowDefaults } from "./use-webflow-tool";
import { WorkspaceAutomationWebflowSettings } from "./workspace-automation-webflow-settings";

const CONNECTIONS = [webflowConnectionFixture];

function WebflowSettingsStory({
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
    webflowEnabled: true,
    ...overrides,
  }));
  const connections = connected ? CONNECTIONS : [];
  useWebflowDefaults({
    organizationSlug: "acme",
    form,
    webflowConnected: connected,
    connections,
    onChange: setForm,
  });
  return (
    <WorkspaceAutomationWebflowSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      webflowConnected={connected}
      connections={connections}
      projectSourceLocale="en-US"
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Webflow settings",
  component: WebflowSettingsStory,
  parameters: { layout: "padded", msw: { handlers: createWebflowMswHandlers() } },
} satisfies Meta<typeof WebflowSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByRole("checkbox", { name: "Blog posts" })).toBeVisible(),
    );
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ discoveryState: "empty" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("No CMS collections on this site.")).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ discoveryState: "loading" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("Loading collections…")).toBeVisible(),
    );
  },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ discoveryState: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load Webflow collections.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false, errors: { webflowConnectionId: "Choose a connection." } },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/Connect Webflow in Integrations first/)).toBeVisible(),
    );
  },
};
