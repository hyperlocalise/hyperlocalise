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
import { PlugIcon } from "@phosphor-icons/react";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { GlossariesIcon } from "@/components/ui/app-icons";
import { NothingFound } from "./nothing-found";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./button";
import { CellText } from "./cell-text";
import { TableColumnsMenu } from "./table-columns-menu";
import { RowName } from "./row-name";
import { StatusBadge, statusSortValue, type StatusKind } from "./status-badge";
import { useTableLayout } from "./use-table-layout";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { RelativeTime } from "./relative-time";
import {
  ListTable,
  RowDetailsButton,
  GroupedTable,
  type GroupedTableColumn,
  type GroupedTableGroup,
  type GroupedTableQuery,
} from "./grouped-table";

type Glossary = { id: string; name: string; terms?: number; languages?: string };

const GLOSSARIES: Glossary[] = [
  { id: "marketing", name: "Marketing", terms: 1200, languages: "English, Japanese" },
  { id: "support", name: "Support", terms: 86 },
];

const COLUMNS: GroupedTableColumn<Glossary>[] = [
  { id: "name", label: "Name", primary: true, cell: (row) => row.name },
  { id: "languages", label: "Languages", width: "wide", cell: (row) => row.languages },
  { id: "terms", label: "Terms", width: "compact", numeric: true, cell: (row) => row.terms },
];

const LOADED: GroupedTableQuery = {
  isLoading: false,
  isError: false,
  isSuccess: true,
  error: null,
};

const OURS: GroupedTableGroup<Glossary> = {
  id: "ours",
  title: "Hyperlocalise",
  icon: <GlossariesIcon className="size-4" />,
  count: GLOSSARIES.length,
  items: GLOSSARIES,
  query: LOADED,
  emptyTitle: "No glossaries yet",
  emptyDescription: "Add the terms your team wants translated the same way each time.",
  emptyAction: <Button size="sm">Create glossary</Button>,
};

const THEIRS: GroupedTableGroup<Glossary> = {
  ...OURS,
  id: "theirs",
  title: "Phrase",
  icon: <PlugIcon className="size-4" />,
  count: 1,
  items: [{ id: "legal", name: "Legal", terms: 340, languages: "English, German, French" }],
};

const meta = {
  title: "UI/Grouped Table",
  component: GroupedTable<Glossary>,
  tags: ["autodocs"],
  args: {
    ariaLabel: "Glossaries",
    columns: COLUMNS,
    groups: [OURS, THEIRS],
    getRowId: (row) => row.id,
  },
} satisfies Meta<typeof GroupedTable<Glossary>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A cell without a value shows a dash, which screen readers read as "No value". */
export const Default: Story = {
  play: async ({ canvas }) => {
    const heading = canvas.getByRole("button", { name: /Phrase/ });
    await userEvent.click(heading);
    await expect(heading).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText("Legal")).not.toBeInTheDocument();
    await userEvent.click(heading);
    await expect(canvas.getByText("Legal")).toBeInTheDocument();
  },
};

/** With one group, turn its heading off. */
export const OneGroup: Story = {
  args: { groups: [OURS], showGroupHeaders: false },
};

export const Loading: Story = {
  args: {
    groups: [
      { ...OURS, count: 0, items: [], query: { ...LOADED, isLoading: true, isSuccess: false } },
    ],
  },
};

/** The first visit says what to do. A search that finds nothing says so instead. */
export const NothingToShow: Story = {
  args: {
    groups: [
      { ...OURS, count: 0, items: [] },
      {
        ...THEIRS,
        count: 0,
        items: [],
        isFiltered: true,
        noResults: <NothingFound things="glossaries" query="Marketing" size="compact" />,
      },
    ],
  },
};

const refetch = fn();

/** One group can fail while the others work. Rows that loaded earlier stay. */
export const Failed: Story = {
  args: {
    groups: [
      OURS,
      {
        ...THEIRS,
        query: {
          isLoading: false,
          isError: true,
          isSuccess: false,
          error: new Error("Phrase took too long to answer."),
          refetch,
        },
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Legal")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(refetch).toHaveBeenCalled();
  },
};

const onLoadMore = fn();

export const LoadMore: Story = {
  args: { groups: [{ ...OURS, count: 40, hasMore: true, onLoadMore }] },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await expect(onLoadMore).toHaveBeenCalled();
  },
};

/** Long text is cut off. Set `overflow: "wrap"` on a column to show all of it. */
export const LongText: Story = {
  args: {
    columns: [COLUMNS[0]!, { ...COLUMNS[1]!, overflow: "wrap" }, COLUMNS[2]!],
    groups: [
      {
        ...OURS,
        title: "Glossaries that every regional marketing and customer support team shares ".repeat(
          4,
        ),
        items: [
          {
            id: "long",
            name: "Words we never translate, in any product, campaign or help article ".repeat(4),
            terms: 1200,
            languages: "English, Japanese, German, French, Spanish, Portuguese, Vietnamese",
          },
        ],
      },
    ],
  },
};

/** Each row stacks: its name on a line of its own, then every value beside its column's name. */
export const Phone: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

type Order = {
  id: string;
  name: string;
  about: string;
  status: StatusKind;
  statusLabel: string;
  project: string;
  words: number | null;
  updated: string;
};

const ORDERS: Order[] = [
  {
    id: "pricing",
    name: "Pricing page",
    about: "Plans, limits and what each one costs",
    status: "waiting",
    statusLabel: "To review",
    project: "Website",
    words: 1240,
    updated: "2026-12-20T09:00:00Z",
  },
  {
    id: "help",
    name: "Help center articles",
    about: "Everything about payments and refunds",
    status: "failed",
    statusLabel: "Failed",
    project: "Help center",
    words: 21650,
    updated: "2026-12-18T09:00:00Z",
  },
  {
    id: "emails",
    name: "Onboarding emails",
    about: "",
    status: "done",
    statusLabel: "Done",
    project: "Lifecycle",
    words: null,
    updated: "2026-12-22T09:00:00Z",
  },
];

const ORDER_COLUMNS: GroupedTableColumn<Order>[] = [
  {
    id: "name",
    label: "Name",
    primary: true,
    sortValue: (row) => row.name,
    cell: (row) => <RowName name={row.name} detail={row.about} />,
  },
  {
    id: "status",
    label: "Status",
    kind: "status",
    width: "compact",
    sortValue: (row) => statusSortValue(row.status),
    cell: (row) => <StatusBadge status={row.status}>{row.statusLabel}</StatusBadge>,
  },
  {
    id: "project",
    label: "Project",
    width: "compact",
    sortValue: (row) => row.project,
    cell: (row) => row.project,
  },
  {
    id: "words",
    label: "Words",
    numeric: true,
    width: "narrow",
    sortValue: (row) => row.words,
    cell: (row) => row.words?.toLocaleString("en"),
  },
  {
    id: "updated",
    label: "Updated",
    kind: "date",
    ...TIME_COLUMN_SIZE,
    sortValue: (row) => Date.parse(row.updated),
    cell: (row) => <RelativeTime value={row.updated} />,
  },
];

function OrdersTable({ listId, hasMore = false }: { listId: string; hasMore?: boolean }) {
  const table = useTableLayout(listId);
  return (
    <Rows spacing="1u">
      <Row spacing="0" alignX="end">
        <TableColumnsMenu columns={ORDER_COLUMNS} table={table} />
      </Row>
      <GroupedTable
        ariaLabel="Orders"
        columns={ORDER_COLUMNS}
        table={table}
        showGroupHeaders={false}
        getRowId={(row) => row.id}
        groups={[
          {
            id: "orders",
            title: "Orders",
            count: ORDERS.length,
            items: ORDERS,
            query: LOADED,
            emptyTitle: "No orders yet",
            hasMore,
            onLoadMore,
          },
        ]}
      />
    </Rows>
  );
}

const rowNames = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("tbody [data-slot=row-name] .font-medium")].map(
    (name) => name.textContent,
  );
const headings = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>("th[data-column]")].map(
    (heading) => heading.dataset.column,
  );

/** For a list on a page. People sort by a heading, drag its edge or the whole heading, and pick the row size in Columns. */
export const PeopleSetItUp: Story = {
  render: () => <OrdersTable listId="story" />,
};

/** The first press sorts, the second turns it around, and the third goes back. Empty values stay last. */
export const Sorting: Story = {
  tags: ["!autodocs"],
  render: () => <OrdersTable listId="story-sorting" />,
  play: async ({ canvas, canvasElement }) => {
    const words = canvas.getByRole("button", { name: "Words" });
    const heading = words.closest("th")!;
    await expect(heading).toHaveAttribute("aria-sort", "none");
    await userEvent.click(words);
    await expect(heading).toHaveAttribute("aria-sort", "descending");
    await expect(rowNames(canvasElement)).toEqual([
      "Help center articles",
      "Pricing page",
      "Onboarding emails",
    ]);
    await userEvent.click(words);
    await expect(rowNames(canvasElement)).toEqual([
      "Pricing page",
      "Help center articles",
      "Onboarding emails",
    ]);
    await userEvent.click(words);
    await expect(heading).toHaveAttribute("aria-sort", "none");
    await expect(rowNames(canvasElement)[1]).toBe("Help center articles");
  },
};

/** While a list has more rows to load, the browser can't sort it. */
export const NotAllLoaded: Story = {
  tags: ["!autodocs"],
  render: () => <OrdersTable listId="story-more" hasMore />,
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Words" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Words column" })).toBeInTheDocument();
  },
};

/** Without a pointer: Alt with an arrow key resizes, and the menu of a heading moves and hides. */
export const WithoutDragging: Story = {
  tags: ["!autodocs"],
  render: () => <OrdersTable listId="story-keyboard" />,
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const project = canvas.getByRole("button", { name: "Project" });
    const heading = project.closest("th")!;
    const width = heading.getBoundingClientRect().width;
    const next = canvasElement.querySelector("th[data-column=words]")!;
    const nextWidth = next.getBoundingClientRect().width;
    project.focus();
    const rtl = getComputedStyle(heading).direction === "rtl";
    await userEvent.keyboard(rtl ? "{Alt>}{ArrowLeft}{/Alt}" : "{Alt>}{ArrowRight}{/Alt}");
    await waitFor(() => expect(Math.round(heading.getBoundingClientRect().width - width)).toBe(16));
    await expect(Math.round(next.getBoundingClientRect().width)).toBe(Math.round(nextWidth));

    await userEvent.click(canvas.getByRole("button", { name: "Project column" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Move forward" }));
    await waitFor(() =>
      expect(headings(canvasElement)).toEqual(["name", "status", "words", "project", "updated"]),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Status column" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Hide column" }));
    await waitFor(() =>
      expect(headings(canvasElement)).toEqual(["name", "words", "project", "updated"]),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Columns" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Reset columns" }));
    await waitFor(() =>
      expect(headings(canvasElement)).toEqual(["name", "status", "project", "words", "updated"]),
    );
  },
};

type Suggestion = { term: string; uses: number; example: string; done?: boolean };

const SUGGESTIONS: Suggestion[] = [
  { term: "Checkout", uses: 12, example: "Go to checkout to pay for everything in your basket." },
  { term: "Basket", uses: 48, example: "Your basket is empty." },
  { term: "Voucher", uses: 31, example: "Enter a voucher.", done: true },
  { term: "Wish list", uses: 25, example: "Move it to your wish list." },
];

function SuggestionsTable() {
  const table = useTableLayout("story-selection");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [openTerm, setOpenTerm] = useState<string>();
  const toggle = ({ term }: Suggestion) => setOpenTerm(openTerm === term ? undefined : term);
  return (
    <ListTable
      ariaLabel="Suggestions"
      table={table}
      rows={SUGGESTIONS}
      getRowId={({ term }) => term}
      columns={[
        {
          id: "term",
          label: "Term",
          primary: true,
          sortValue: ({ term }) => term,
          cell: (suggestion) => (
            <RowName
              leading={
                <RowDetailsButton
                  open={openTerm === suggestion.term}
                  label={`Details: ${suggestion.term}`}
                  onToggle={suggestion.done ? undefined : () => toggle(suggestion)}
                />
              }
              name={suggestion.term}
              fullName={suggestion.term}
            />
          ),
        },
        {
          id: "example",
          label: "Example",
          width: "text",
          minRem: 10,
          cell: ({ example }) => <CellText lang="en">{example}</CellText>,
        },
        {
          id: "uses",
          label: "Uses",
          help: "How often the term is in the source text",
          numeric: true,
          width: "narrow",
          sortValue: ({ uses }) => uses,
          cell: ({ uses }) => uses,
        },
      ]}
      onRowClick={(suggestion) => (suggestion.done ? undefined : toggle(suggestion))}
      details={{
        isOpen: ({ term }) => term === openTerm,
        render: ({ done, example }) => (done ? null : `Found in the shop: ${example}`),
      }}
      selection={{
        selectedIds,
        onSelect: (ids, selected) =>
          setSelectedIds((current) => {
            const next = new Set(current);
            for (const id of ids) {
              if (selected) next.add(id);
              else next.delete(id);
            }
            return next;
          }),
        label: ({ term }) => `Select ${term}`,
        allLabel: "Select all suggestions",
        isRowDisabled: ({ done }) => done === true,
      }}
    />
  );
}

/** Rows that people pick and open. Shift picks every row in between, in the order on screen. */
export const PickAndOpen: Story = {
  render: () => <SuggestionsTable />,
  play: async ({ canvas }) => {
    const user = userEvent.setup();
    const box = (name: string) => canvas.getByRole("checkbox", { name });
    await user.click(canvas.getByRole("button", { name: "Uses" }));
    await user.click(box("Select Basket"));
    await user.keyboard("{Shift>}");
    await user.click(box("Select Checkout"));
    await user.keyboard("{/Shift}");
    await expect(box("Select Wish list")).toBeChecked();
    // It is in between, but nobody can pick it any more.
    await expect(box("Select Voucher")).not.toBeChecked();
    await expect(box("Select all suggestions")).toBeChecked();

    const open = canvas.getByRole("button", { name: "Details: Basket" });
    await user.click(canvas.getByText("Your basket is empty."));
    await expect(open).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(canvas.getByText(/^Found in the shop: Your basket/)).toBeVisible());
    await user.click(open);
    await expect(open).toHaveAttribute("aria-expanded", "false");
  },
};
