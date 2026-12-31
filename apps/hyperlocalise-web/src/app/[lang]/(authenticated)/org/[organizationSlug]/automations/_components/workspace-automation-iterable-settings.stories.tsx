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
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";

import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationIterableSettings } from "./workspace-automation-iterable-settings";

const LIST_URL = "*/v1/orgs/:organizationSlug/iterable/library";

const library = {
  templates: [
    { id: "a-1", name: "Welcome" },
    { id: "a-2", name: "Goodbye" },
  ],
  snippets: [{ id: "b-1", name: "Footer" }],
};

function WorkspaceAutomationIterableSettingsStory({
  connected = true,
  form: initialForm,
}: {
  connected?: boolean;
  form?: Partial<WorkspaceAutomationFormState>;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>({
    ...createDefaultWorkspaceAutomationFormState(),
    iterableEnabled: true,
    projectId: "project-1",
    ...initialForm,
  });
  return (
    <div className="max-w-xl p-6">
      <WorkspaceAutomationIterableSettings
        organizationSlug="acme"
        form={form}
        errors={{}}
        iterableConnected={connected}
        projectSourceLocale="en"
        projectTargetLocales={["fr-FR", "ja-JP"]}
        onChange={setForm}
      />
    </div>
  );
}

const meta = {
  title: "App/Automations/Iterable settings",
  component: WorkspaceAutomationIterableSettingsStory,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: [http.get(LIST_URL, () => HttpResponse.json(library))] },
  },
} satisfies Meta<typeof WorkspaceAutomationIterableSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas, canvasElement }) => {
    const picker = await canvas.findByRole("button", { name: /^Templates:/ });
    await userEvent.click(picker);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole("option", { name: "Goodbye" }));
    await expect(picker).toHaveTextContent("Goodbye");
  },
};

export const WithSelection: Story = {
  args: { form: { iterableTemplateIds: ["a-1"], iterableSnippetIds: ["b-1"] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: /^Templates:/ })).toHaveTextContent(
      "Welcome",
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: /^Templates:/ })).toBeDisabled();
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: [http.get(LIST_URL, () => HttpResponse.json({ templates: [], snippets: [] }))],
    },
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(LIST_URL, async () => {
          await delay("infinite");
          return HttpResponse.json(library);
        }),
      ],
    },
  },
};

export const LoadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(LIST_URL, () =>
          HttpResponse.json({ error: "unavailable", message: "Down" }, { status: 503 }),
        ),
      ],
    },
  },
};
