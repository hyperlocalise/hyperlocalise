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
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";

import { MailchimpResourceTree } from "./mailchimp-resource-tree";

const LIBRARY_URL = "*/v1/orgs/:organizationSlug/mailchimp/library";

type TreeProps = ComponentProps<typeof MailchimpResourceTree>;

const library = {
  campaigns: [
    { id: "campaign-1", name: "Welcome" },
    { id: "campaign-2", name: "Goodbye" },
  ],
  templates: [{ id: "11", name: "Promo" }],
  unsupportedTemplates: [
    {
      id: "14",
      name: "Care guide",
      reason: "drag-and-drop (import campaigns or HTML templates instead)",
    },
  ],
  warnings: ["Care guide is drag-and-drop. Import the campaign instead."],
};

const emptyLibrary = {
  campaigns: [],
  templates: [],
  unsupportedTemplates: [],
  warnings: [],
};

function MailchimpResourceTreeStory(props: Partial<TreeProps>) {
  const [selection, setSelection] = useState<TreeProps["selection"]>({
    campaign: ["campaign-1"],
    template: [],
  });
  return (
    <div className="max-w-xl p-6">
      <MailchimpResourceTree
        organizationSlug="acme"
        enabled
        connected
        selection={selection}
        onToggle={(kind, id) =>
          setSelection((current) => ({
            ...current,
            [kind]: current[kind].includes(id)
              ? current[kind].filter((value) => value !== id)
              : [...current[kind], id],
          }))
        }
        {...props}
      />
    </div>
  );
}

const meta = {
  title: "App/Automations/Mailchimp content",
  component: MailchimpResourceTreeStory,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: [http.get(LIBRARY_URL, () => HttpResponse.json({ library }))] },
  },
} satisfies Meta<typeof MailchimpResourceTreeStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    const checkbox = await canvas.findByRole("checkbox", { name: "Goodbye" });
    await userEvent.click(checkbox);
    await expect(checkbox).toBeChecked();
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
};

export const NotConnected: Story = {
  args: { connected: false, enabled: false },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText("Connect Mailchimp in Integrations before choosing content."),
      ).toBeVisible(),
    );
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: [http.get(LIBRARY_URL, () => HttpResponse.json({ library: emptyLibrary }))],
    },
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(LIBRARY_URL, async () => {
          await delay("infinite");
          return HttpResponse.json({ library });
        }),
      ],
    },
  },
};

export const LoadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(LIBRARY_URL, () =>
          HttpResponse.json({ error: "unavailable", message: "Down" }, { status: 503 }),
        ),
      ],
    },
  },
};
