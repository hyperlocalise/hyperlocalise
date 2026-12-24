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

import { OptionRow } from "@/components/ui/option-row";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { PropertyPill } from "@/components/ui/property-menu";

import { IssueSheetImportDialog } from "./issue-sheet-import-dialog";

const CSV = [
  "Summary,Status,External ID,Where it happens,Area,Assignee,Internal tracking reference (legacy system)",
  'Price label is cut off,In progress,QX-1,"On small screens, in the cart, when the total is longer than the button beside it",Checkout,mina@example.com,',
  ",Open,QX-2,No title here,Checkout,,",
  "Date format is unclear,Parked,QX-3,,Account,,",
].join("\n");

const meta = {
  title: "App/Queries/Import dialog",
  component: IssueSheetImportDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_website",
    columns: [
      { id: "column_1", key: "sprint", label: "Sprint", type: "select", icon: "calendar" },
      { id: "column_2", key: "product_area", label: "Product area", type: "text" },
    ],
    onImported: async () => undefined,
  },
  parameters: {
    msw: {
      handlers: [
        http.post("*/issue-sheet/import", async ({ request }) => {
          const { dryRun } = (await request.json()) as { dryRun: boolean };
          return HttpResponse.json(
            {
              import: {
                dryRun,
                totalRows: 5,
                created: 2,
                skippedDuplicates: 1,
                skippedInvalid: 2,
                columnsCreated: [{ id: "c", key: "area", label: "Area", type: "select" }],
                warnings: [
                  { row: 6, message: 'Unknown issue type "Riddle", defaulted to general question' },
                ],
                errors: [
                  { row: 3, message: "Title is required" },
                  { row: 5, message: "Unknown status: Parked" },
                ],
              },
            },
            { status: dryRun ? 200 : 201 },
          );
        }),
      ],
    },
  },
} satisfies Meta<typeof IssueSheetImportDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function chooseFile(content = CSV, name = "queries-2026-12.csv") {
  await waitFor(() => expect(screen.getByRole("button", { name: "Choose file" })).toBeVisible());
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  await userEvent.upload(input, new File([content], name), { pointerEventsCheck: 0 });
}

export const ChooseFile: Story = {};

/** From the Queries of the workspace, it asks for the project first. */
export const ChooseProject: Story = {
  args: {
    projectId: "",
    fileDisabled: true,
    projectPicker: (
      <OptionRow label="Project">
        <PropertyPill empty showCaret icon={<ProjectsIcon />}>
          Choose a project
        </PropertyPill>
      </OptionRow>
    ),
  },
};

export const Columns: Story = {
  play: async () => {
    await chooseFile();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Summary becomes: Title" })).toBeVisible(),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Where it happens becomes/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Description/ }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Where it happens becomes: Description" }),
      ).toBeVisible(),
    );
  },
};

export const NoTitle: Story = {
  play: async () => {
    await chooseFile("Theme,Notes\nLayout,Cut off");
    await waitFor(() => expect(screen.getByText("Choose which column is the title")).toBeVisible());
  },
};

export const UnreadableFile: Story = {
  play: async () => {
    await chooseFile('Title\n"Label is cut off');
    await waitFor(() => expect(screen.getByText(/^Couldn't read the spreadsheet/)).toBeVisible());
  },
};

export const Preview: Story = {
  play: async () => {
    await chooseFile();
    await userEvent.click(await screen.findByRole("button", { name: "Preview import" }));
    await waitFor(() => expect(screen.getByText("2 queries to import")).toBeVisible());
  },
};

export const Imported: Story = {
  play: async () => {
    await chooseFile();
    await userEvent.click(await screen.findByRole("button", { name: "Preview import" }));
    await userEvent.click(await screen.findByRole("button", { name: "Import 2 queries" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Done" })).toBeVisible());
  },
};
