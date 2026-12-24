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
    await userEvent.type(
      await screen.findByRole("textbox", { name: /^Name/ }),
      "Onboarding emails",
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Source locale" }));
    await userEvent.click(await screen.findByRole("option", { name: /\(en-US\)$/ }));
    await userEvent.click(screen.getByRole("combobox", { name: "Target locales" }));
    await userEvent.click(await screen.findByRole("option", { name: /\(fr-FR\)$/ }));
    await userEvent.click(await screen.findByRole("option", { name: /\(de-DE\)$/ }));
    await userEvent.click(screen.getByRole("combobox", { name: /^Use in projects/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Lifecycle emails" }));
    await userEvent.keyboard("{Escape}");
    await expect(
      screen.getByRole("button", { name: "Remove Lifecycle emails" }),
    ).toBeInTheDocument();
  },
};

export const MissingFields: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Create memory" }));
    await screen.findByText("Choose a source locale.");
  },
};
