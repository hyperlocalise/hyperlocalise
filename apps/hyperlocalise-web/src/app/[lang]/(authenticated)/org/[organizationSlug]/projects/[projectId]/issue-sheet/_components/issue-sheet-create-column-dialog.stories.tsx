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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { IssueSheetCreateColumnDialog } from "./issue-sheet-create-column-dialog";

const meta = {
  title: "App/Queries/Add column dialog",
  component: IssueSheetCreateColumnDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_website",
    existingKeys: ["sprint"],
    onCreated: async () => undefined,
  },
} satisfies Meta<typeof IssueSheetCreateColumnDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NameMissing: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Give the column a name.")).toBeVisible());
  },
};

async function chooseSelect() {
  await userEvent.type(await screen.findByRole("textbox", { name: "Column name" }), "Sprint");
  await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
  await userEvent.click(await screen.findByRole("option", { name: /^Select/ }));
}

export const ChoicesMissing: Story = {
  play: async () => {
    await chooseSelect();
    await userEvent.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Add at least one choice.")).toBeVisible());
  },
};

export const Failed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("*/issue-sheet/columns", () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only project managers can add columns." },
            { status: 403 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    await chooseSelect();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Choices" }),
      "Backlog, Sprint 24, Blocked",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(screen.getByText("Couldn't add the column")).toBeVisible());
  },
};
