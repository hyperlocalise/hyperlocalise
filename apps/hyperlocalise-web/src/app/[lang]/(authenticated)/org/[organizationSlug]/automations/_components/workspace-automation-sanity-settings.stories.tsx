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

import { createSanityMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms-msw-handlers";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useSanityDefaults } from "./use-sanity-tool";
import { WorkspaceAutomationSanitySettings } from "./workspace-automation-sanity-settings";

const DATASET = { sanityProjectId: "abc123", sanityDataset: "production" };

function SanitySettingsStory({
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
    sanityEnabled: true,
    ...overrides,
  }));
  useSanityDefaults({
    organizationSlug: "acme",
    form,
    sanityConnected: connected,
    projectSourceLocale: "en-US",
    onChange: setForm,
  });
  return (
    <WorkspaceAutomationSanitySettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      sanityConnected={connected}
      projectSourceLocale="en-US"
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Sanity settings",
  component: SanitySettingsStory,
  parameters: { layout: "padded", msw: { handlers: createSanityMswHandlers() } },
} satisfies Meta<typeof SanitySettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  args: { form: DATASET },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText("2 locales from locale")).toBeVisible(),
    );
  },
};

export const Empty: Story = {
  args: { form: DATASET },
  parameters: { msw: { handlers: createSanityMswHandlers({ state: "empty" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/No translatable document types found/)).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  args: { form: DATASET },
  parameters: { msw: { handlers: createSanityMswHandlers({ state: "loading" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Loading projects…")).toBeVisible());
  },
};

export const LoadFailed: Story = {
  args: { form: DATASET },
  parameters: { msw: { handlers: createSanityMswHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load document types.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false, errors: { sanityProjectId: "Choose a project." } },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Choose a project.")).toBeVisible());
  },
};
