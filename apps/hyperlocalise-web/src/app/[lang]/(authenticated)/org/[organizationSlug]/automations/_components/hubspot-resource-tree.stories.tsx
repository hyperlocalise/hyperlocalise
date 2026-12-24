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

import { HubspotResourceTree } from "./hubspot-resource-tree";

const LIBRARY_URL = "*/v1/orgs/:organizationSlug/hubspot/library";

type TreeProps = ComponentProps<typeof HubspotResourceTree>;

const library = {
  emails: [
    { id: "email-1", name: "Welcome" },
    { id: "email-2", name: "Goodbye" },
  ],
  forms: [{ id: "form-1", name: "Newsletter" }],
  blogPosts: [{ id: "post-1", name: "Launch" }],
  landingPages: [],
  websitePages: [],
  messageTemplates: [],
  warnings: [],
};

const emptyLibrary = {
  emails: [],
  forms: [],
  blogPosts: [],
  landingPages: [],
  websitePages: [],
  messageTemplates: [],
  warnings: [],
};

function HubspotResourceTreeStory(props: Partial<TreeProps>) {
  const [selection, setSelection] = useState<TreeProps["selection"]>({
    email: ["email-1"],
    form: [],
    blog: ["gone"],
    "landing-page": [],
    "website-page": [],
    "message-template": [],
  });
  return (
    <div className="max-w-xl p-6">
      <HubspotResourceTree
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
  title: "App/Automations/HubSpot content",
  component: HubspotResourceTreeStory,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: [http.get(LIBRARY_URL, () => HttpResponse.json({ library }))] },
  },
} satisfies Meta<typeof HubspotResourceTreeStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    const checkbox = await canvas.findByRole("checkbox", { name: "Select Goodbye" });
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
        canvas.getByText("Connect HubSpot in Integrations before choosing content."),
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
