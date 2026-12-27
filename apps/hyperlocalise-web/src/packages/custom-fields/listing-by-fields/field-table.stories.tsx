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
import { useState } from "react";
import { useIntl } from "react-intl";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { SelectionBar } from "@/components/ui/selection-bar";
import { Text } from "@/components/ui/typography";
import {
  customFieldValuesFixture,
  jobFieldsFixture,
  worstCaseFieldsFixture,
  worstCaseValuesFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { sortByField } from "./field-list";
import { FieldSelectionAction } from "./field-selection-action";
import { FieldTable } from "./field-table";
import { useFieldTableFixture } from "./field-table.fixture";
import { FieldTableMenus } from "./field-table-menus";
import { DEFAULT_FIELD_TABLE_VIEW, type FieldTableRow } from "./field-table-view";

const [client, order, , budget] = jobFieldsFixture;
const [northwind, bluebird] = client!.options;

const rows: FieldTableRow[] = [
  { id: "1", name: "Pricing page", values: customFieldValuesFixture, editable: true },
  {
    id: "2",
    name: "Summer newsletter",
    values: { [client!.id]: bluebird!.id, [order!.id]: "BB-7", [budget!.id]: 1250.5 },
    editable: true,
  },
  { id: "3", name: "Safety manual", values: {}, editable: true },
  { id: "4", name: "Checkout texts", values: { [client!.id]: northwind!.id }, editable: true },
];

const meta = {
  title: "Packages/Custom fields/Listing by fields/Field Table",
  component: FieldTable,
  subcomponents: { FieldTableMenus, FieldSelectionAction },
  tags: ["autodocs"],
  args: {
    label: "Jobs",
    nameHeading: "Job",
    rows,
    columns: [],
    data: {
      fields: jobFieldsFixture,
      view: DEFAULT_FIELD_TABLE_VIEW,
      onViewChange: fn(),
      onChange: fn(),
    },
    renderName: (row) => <Text size="small">{row.name}</Text>,
    emptyLabel: "No jobs match your search or filters.",
  },
  render: function TableStory(args) {
    const intl = useIntl();
    const table = useFieldTableFixture(args.rows, {
      fields: args.data.fields,
      canManage: args.data.columnActions !== undefined,
      view: args.data.view,
    });
    const [selected, setSelected] = useState<readonly string[]>([]);
    return (
      <Rows spacing="1.5u">
        <FieldTableMenus data={table.data} />
        <FieldTable
          {...args}
          rows={sortByField(table.rows, table.data.fields, table.data.view.sort, intl)}
          data={table.data}
          selection={{
            isSelected: (id) => selected.includes(id),
            count: selected.length,
            onSetMany: (ids, on) =>
              setSelected((current) =>
                on ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)),
              ),
          }}
        />
        <SelectionBar
          count={selected.length}
          total={table.rows.length}
          onSelectAll={() => setSelected(table.rows.map(({ id }) => id))}
          onClear={() => setSelected([])}
        >
          <FieldSelectionAction
            fields={table.data.fields}
            onSet={(field, value) => table.setMany(selected, field, value)}
          />
        </SelectionBar>
      </Rows>
    );
  },
} satisfies Meta<typeof FieldTable>;

export default meta;
type Story = StoryObj<typeof meta>;

const managed = {
  ...meta.args.data,
  columnActions: { onAdd: fn(), onEdit: fn(), onDelete: fn() },
};

/** Managers add, change and delete fields from the columns. */
export const Default: Story = { args: { data: managed } };

/** Everyone else fills them in. */
export const WithoutManaging: Story = {};

export const Grouped: Story = {
  args: { data: { ...managed, view: { ...DEFAULT_FIELD_TABLE_VIEW, groupFieldId: client!.id } } },
};

export const ReadOnly: Story = {
  args: { rows: rows.map((row) => ({ ...row, editable: false })) },
};

export const Loading: Story = { args: { rows: [], isLoading: true } };

export const NoMatches: Story = { args: { rows: [] } };

/** People click a value and type. Enter saves it. */
export const TypesAValue: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const row = within(canvas.getByRole("row", { name: /Safety manual/ }));
    await userEvent.click(row.getByRole("button", { name: /PO number/ }));
    await userEvent.keyboard("KB-31{Enter}");
    await expect(await row.findByText("KB-31")).toBeInTheDocument();
  },
};

/** Rows without a value stay last, whichever way the list is sorted. */
export const Sorts: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Budget" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sort descending" }));
    const names = canvas.getAllByRole("rowheader").map((cell) => cell.textContent);
    await expect(names.slice(0, 2)).toEqual(["Pricing page", "Summer newsletter"]);
    await expect(canvas.getByRole("columnheader", { name: "Budget" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
  },
};

/** A field that people add here goes last, and the table moves to its column. */
export const MovesToANewColumn: Story = {
  tags: ["!autodocs"],
  args: { data: managed },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Add field" })[0]!);
    const head = await canvas.findByRole("columnheader", { name: "New field" });
    const { right } = canvasElement.getBoundingClientRect();
    await waitFor(() => expect(head.getBoundingClientRect().right).toBeLessThanOrEqual(right));
  },
};

/** A value for all the selected rows at once. */
export const SetsMany: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select all" }));
    await userEvent.click(canvas.getByRole("button", { name: "Set field" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Client" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Bluebird Travel" }));
    await expect(await canvas.findAllByRole("button", { name: /Bluebird Travel/ })).toHaveLength(4);
  },
};

const worstCaseRows: FieldTableRow[] = [
  {
    id: "1",
    name: "Q3 Board Deck: FINAL (revised) v12 [approved by legal] for Aleksandra Wiśniewska-Kowalczyk.pdf",
    values: worstCaseValuesFixture,
    editable: true,
  },
  { id: "2", name: "J", values: {}, editable: true },
  {
    id: "3",
    name: "IMG_20250914_183022_HDR_portrait_edited_edited_for_the_newsletter.HEIC",
    values: { [worstCaseFieldsFixture[2]!.id]: 0, [worstCaseFieldsFixture[1]!.id]: true },
    editable: false,
  },
  { id: "4", name: "دليل السلامة", values: worstCaseValuesFixture, editable: false },
];

export const WorstCase: Story = {
  args: { rows: worstCaseRows, data: { ...managed, fields: worstCaseFieldsFixture } },
};

export const WorstCaseGrouped: Story = {
  args: {
    rows: worstCaseRows,
    data: {
      ...managed,
      fields: worstCaseFieldsFixture,
      view: { ...DEFAULT_FIELD_TABLE_VIEW, groupFieldId: worstCaseFieldsFixture[0]!.id },
    },
  },
};
