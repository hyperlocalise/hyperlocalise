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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import type { IssueSheetColumn } from "@/packages/queries/answering-queries/issue-sheet-column-types";
import { ProjectIssueColumnsSettings } from "./project-issue-columns-settings";

const PATH = "*/v1/orgs/acme/projects/project_1/issue-sheet/columns";

function column(input: Pick<IssueSheetColumn, "id" | "key" | "label"> & Partial<IssueSheetColumn>) {
  return {
    layer: "custom",
    type: "text",
    config: {},
    sortOrder: 0,
    hidden: false,
    icon: null,
    ...input,
  } satisfies IssueSheetColumn;
}

const initial = [
  column({ id: "col_area", key: "product_area", label: "Product area" }),
  column({ id: "col_contact", key: "contact", label: "Contact", type: "user" }),
  column({ id: "col_ticket", key: "ticket", label: "Client ticket", hidden: true }),
  column({
    id: "col_sprint",
    key: "sprint",
    label: "Sprint",
    type: "select",
    icon: "flag",
    config: {
      options: [
        { id: "backlog", label: "Backlog" },
        { id: "s24", label: "Sprint 24" },
        { id: "blocked", label: "Blocked by the client's legal review in Germany and Austria" },
      ],
    },
  }),
];

/** go-svc answers that keep the columns in memory, so changes stick. */
function handlers() {
  let columns: IssueSheetColumn[] = [...initial];
  return [
    http.get(PATH, () => HttpResponse.json({ columns })),
    http.post(PATH, async ({ request }) => {
      const body = (await request.json()) as Partial<IssueSheetColumn>;
      const created = column({ id: "col_new", key: "new", label: "New", ...body });
      columns = [...columns, created];
      return HttpResponse.json({ column: created });
    }),
    http.put(`${PATH}/order`, async ({ request }) => {
      const { columnIds } = (await request.json()) as { columnIds: string[] };
      columns = columnIds.flatMap((id) => columns.filter((entry) => entry.id === id));
      return HttpResponse.json({ columns });
    }),
    http.patch(`${PATH}/:columnId`, async ({ params, request }) => {
      const body = (await request.json()) as Partial<IssueSheetColumn>;
      columns = columns.map((entry) =>
        entry.id === params.columnId ? { ...entry, ...body } : entry,
      );
      return HttpResponse.json({ column: columns.find((entry) => entry.id === params.columnId) });
    }),
    http.delete(`${PATH}/:columnId`, ({ params }) => {
      columns = columns.filter((entry) => entry.id !== params.columnId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

const meta = {
  title: "App/Project settings/Query columns",
  component: ProjectIssueColumnsSettings,
  args: { organizationSlug: "acme", projectId: "project_1" },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ProjectIssueColumnsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { msw: { handlers: handlers() } },
};

/** The mark follows the column to its new place. */
export const ColumnMoved: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    const row = (await canvas.findByText("Contact")).closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Move Contact up" }));
    await waitFor(() =>
      expect(canvas.getByText("Contact").closest("li")).toHaveTextContent("Moved"),
    );
    await expect(canvas.getByText("Contact").closest("li")!.nextElementSibling).toHaveTextContent(
      "Product area",
    );
  },
};

export const ColumnAdded: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText("Contact");
    await userEvent.click(canvas.getByRole("button", { name: "Add column" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Column name" }), "Severity");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add column" }));
    await waitFor(() =>
      expect(canvas.getByText("Severity").closest("li")).toHaveTextContent("Added"),
    );
  },
};

/** A deleted column stays a moment, with nothing left to press, so the list doesn't jump. */
export const ColumnDeleted: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    const row = (await canvas.findByText("Contact")).closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: /^Delete/ }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Delete/ }),
    );
    await waitFor(() => expect(row).toHaveTextContent("Removed"));
    await expect(within(row).getByRole("button", { name: "Choose column icon" })).toBeDisabled();
    await expect(within(row).getAllByRole("button")).toHaveLength(1);
  },
};

async function editSprint() {
  await userEvent.click(await screen.findByRole("button", { name: "Edit Sprint" }));
  return within(await screen.findByRole("dialog", { name: "Edit column" }));
}

/** Enter goes to a new line, and a renamed choice stays the same one. */
export const ChoicesEdited: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async () => {
    const dialog = await editSprint();
    const sprint = dialog.getByRole("textbox", { name: "Choice 2" });
    await userEvent.clear(sprint);
    await userEvent.type(sprint, "Sprint 25{Enter}Sprint 26");
    await expect(dialog.getByRole("textbox", { name: "Choice 3" })).toHaveValue("Sprint 26");
    await userEvent.click(dialog.getByRole("button", { name: "Remove Backlog" }));
    await waitFor(() =>
      expect(dialog.getByText("Queries lose these choices: Backlog.")).toBeInTheDocument(),
    );
  },
};

export const ChoiceRepeated: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async () => {
    const dialog = await editSprint();
    await userEvent.click(dialog.getByRole("button", { name: "Add choice" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Choice 4" }), "backlog");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(dialog.getByText("Two choices have the same name.")).toBeInTheDocument();
    await expect(dialog.getByRole("textbox", { name: "Choice 4" })).toBeInvalid();
  },
};

export const ColumnRenamed: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas }) => {
    const dialog = await editSprint();
    const name = dialog.getByRole("textbox", { name: "Column name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Milestone");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(canvas.getByText("Milestone").closest("li")).toHaveTextContent("Saved"),
    );
  },
};

export const SaveFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.patch(`${PATH}/:columnId`, () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only project managers can change columns." },
            { status: 403 },
          ),
        ),
        ...handlers(),
      ],
    },
  },
  play: async () => {
    const dialog = await editSprint();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText("Couldn't save the column")).toBeInTheDocument();
  },
};
