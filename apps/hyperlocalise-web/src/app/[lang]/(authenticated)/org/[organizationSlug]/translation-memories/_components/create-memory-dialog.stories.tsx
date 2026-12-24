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
import { http, HttpResponse } from "msw";
import { expect, fn, screen } from "storybook/test";

import { CreateMemoryDialog } from "./create-memory-dialog";

const meta = {
  title: "App/TranslationMemories/CreateMemoryDialog",
  component: CreateMemoryDialog,
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:slug/projects", () =>
          HttpResponse.json({
            projects: [
              { id: "project-1", name: "Lifecycle emails" },
              { id: "project-2", name: "Product website" },
            ],
          }),
        ),
      ],
    },
  },
  args: {
    organizationSlug: "acme",
    open: true,
    onClose: fn(),
    onCreated: fn(),
    onImportFile: fn(),
  },
} satisfies Meta<typeof CreateMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FilledIn: Story = {
  play: async ({ userEvent }) => {
    const field = (name: RegExp) => screen.findByRole("button", { name });
    await userEvent.type(await screen.findByRole("textbox", { name: "Name" }), "Onboarding emails");
    await userEvent.click(await field(/^Source locale:/));
    await userEvent.click(await screen.findByRole("option", { name: /en-US$/ }));
    await userEvent.click(await field(/^Target locales:/));
    for (const locale of [/fr-FR$/, /de-DE$/, /ja-JP$/]) {
      await userEvent.click(await screen.findByRole("option", { name: locale }));
    }
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await field(/^Use in projects:/));
    await userEvent.click(await screen.findByRole("option", { name: /Lifecycle emails/ }));
    await userEvent.keyboard("{Escape}");
    await expect(await field(/^Use in projects:/)).toHaveAccessibleName(
      "Use in projects: Lifecycle emails",
    );
  },
};

export const MissingFields: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Create memory" }));
    await screen.findByText("Choose a source locale.");
  },
};
