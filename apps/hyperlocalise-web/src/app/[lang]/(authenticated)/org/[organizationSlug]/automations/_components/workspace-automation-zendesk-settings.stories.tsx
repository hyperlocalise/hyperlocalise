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

import { createZendeskMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms-msw-handlers";
import { zendeskConnectionFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useZendeskDefaults } from "./use-zendesk-tool";
import { WorkspaceAutomationZendeskSettings } from "./workspace-automation-zendesk-settings";

const CONNECTIONS = [zendeskConnectionFixture];

function ZendeskSettingsStory({
  connected = true,
  errors = {},
}: {
  connected?: boolean;
  errors?: WorkspaceAutomationFieldErrors;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    zendeskEnabled: true,
  }));
  const connections = connected ? CONNECTIONS : [];
  useZendeskDefaults({
    form,
    connections,
    onChange: setForm,
  });
  return (
    <WorkspaceAutomationZendeskSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      zendeskConnected={connected}
      connections={connections}
      projectSourceLocale="en-US"
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Zendesk settings",
  component: ZendeskSettingsStory,
  parameters: { layout: "padded", msw: { handlers: createZendeskMswHandlers() } },
} satisfies Meta<typeof ZendeskSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByRole("button", { name: /^Sections:/ })).toBeVisible(),
    );
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ helpCenterState: "empty" }) } },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ helpCenterState: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ helpCenterState: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText(/Couldn't load the Zendesk/, {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false, errors: { zendeskConnectionId: "Choose a connection." } },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/Connect Zendesk in Integrations first/)).toBeVisible(),
    );
  },
};
