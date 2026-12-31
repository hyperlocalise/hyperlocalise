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

import { createIntercomMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms-msw-handlers";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useIntercomDefaults } from "./use-intercom-tool";
import { WorkspaceAutomationIntercomSettings } from "./workspace-automation-intercom-settings";

function IntercomSettingsStory({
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
    intercomEnabled: true,
    ...overrides,
  }));
  useIntercomDefaults({
    organizationSlug: "acme",
    form,
    intercomConnected: connected,
    onChange: setForm,
  });
  return (
    <WorkspaceAutomationIntercomSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      intercomConnected={connected}
      projectSourceLocale="en-US"
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Intercom settings",
  component: IntercomSettingsStory,
  parameters: { layout: "padded", msw: { handlers: createIntercomMswHandlers() } },
} satisfies Meta<typeof IntercomSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("combobox", { name: "Help Center" })).toHaveTextContent(
      "Customer Support",
    );
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: createIntercomMswHandlers({ state: "empty" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("Select a help center first.")).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createIntercomMswHandlers({ state: "loading" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("Loading help centers…")).toBeVisible(),
    );
  },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createIntercomMswHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load Intercom help centers.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false, errors: { intercomHelpCenterId: "Choose a Help Center." } },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("Choose a Help Center.")).toBeVisible(),
    );
  },
};
