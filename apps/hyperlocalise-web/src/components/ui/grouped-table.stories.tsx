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
import { PlugIcon } from "@phosphor-icons/react";
import { GlossariesIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";

import { Button } from "./button";
import {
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
        noResults: { title: "No glossaries match", description: "Try another name." },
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
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }));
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
