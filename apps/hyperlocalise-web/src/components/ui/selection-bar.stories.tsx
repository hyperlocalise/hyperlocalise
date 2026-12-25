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
import { ArrowCounterClockwiseIcon, DownloadSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { useRangeSelection } from "@/hooks/use-range-selection";

import { DoneIcon, FailedIcon } from "./app-icons";
import { Checkbox } from "./checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { SelectionBar, SelectionBarAction, type SelectionBarProps } from "./selection-bar";
import { type SelectionResult, useSelectionResult } from "./selection-result";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

const actions = (
  <>
    <SelectionBarAction icon={<DoneIcon />} tone="success">
      Approve
    </SelectionBarAction>
    <SelectionBarAction icon={<DownloadSimpleIcon />}>Export</SelectionBarAction>
    <SelectionBarAction icon={<TrashIcon />} destructive>
      Delete
    </SelectionBarAction>
  </>
);

const meta = {
  title: "UI/SelectionBar",
  component: SelectionBar,
  subcomponents: { SelectionBarAction },
  tags: ["autodocs"],
  args: { count: 3, total: 1240, onSelectAll: fn(), onClear: fn(), children: actions },
  argTypes: { children: { control: false }, note: { control: "text" } },
} satisfies Meta<typeof SelectionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The count first, then Select all and Clear, then the actions with Delete last. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Select all 1,240" }));
    await expect(args.onSelectAll).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Clear selection" }));
    await expect(args.onClear).toHaveBeenCalledOnce();
  },
};

/** Once everything is selected, the checkbox is ticked and Select all goes away. */
export const AllSelected: Story = {
  args: { count: 1240 },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("checkbox")).toBeChecked();
    await expect(canvas.queryByRole("button", { name: /^Select all/ })).toBeNull();
  },
};

/** When Select all can't reach the whole list, `scope` makes the button say so. */
export const PartOfTheList: Story = {
  render: (args) => (
    <Rows spacing="2u">
      <SelectionBar {...args} total={50} scope="page" />
      <SelectionBar {...args} total={100} scope="loaded" note="You can select at most 100 issues" />
    </Rows>
  ),
};

/** `progress` locks the bar while an action runs, and keeps it there when the selection empties. */
export const Running: Story = {
  args: {
    count: 40,
    total: 40,
    progress: { label: "Approving entries", completed: 12, total: 40, onStop: () => undefined },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Delete" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Clear selection" })).toBeDisabled();
    await expect(await canvas.findByRole("button", { name: "Stop" })).toBeEnabled();
  },
};

function WithResult({
  count,
  title,
  detail,
  reasons,
  failed,
  action,
  ...props
}: Partial<SelectionBarProps> & SelectionResult & { count: number }) {
  const [selected, setSelected] = useState(count);
  const result = useSelectionResult();
  const { show } = result;
  useEffect(
    () => show({ title, detail, reasons, failed, action }),
    [action, detail, failed, reasons, show, title],
  );
  return (
    <SelectionBar
      total={40}
      onSelectAll={() => setSelected(40)}
      onClear={() => setSelected(0)}
      {...props}
      count={selected}
      result={result}
    >
      {actions}
    </SelectionBar>
  );
}

/** What the last action did. The bar stays for it when no row is selected any more, then goes. */
export const Result: Story = {
  render: () => <WithResult count={0} title="12 entries approved" />,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("12 entries approved")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Delete" })).toBeNull();
    await waitFor(() => expect(canvas.queryByRole("toolbar")).toBeNull(), { timeout: 6000 });
  },
};

const lockedReasons = ["2 entries are locked and are still selected"];

/** When some rows could not take the action, it says why and stays until people close it. */
export const ResultWithProblems: Story = {
  render: () => <WithResult count={2} title="10 entries approved" reasons={lockedReasons} />,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("10 entries approved")).toBeVisible());
    await expect(canvas.getByText("2 selected")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(canvas.queryByText("10 entries approved")).toBeNull());
    await expect(canvas.getByText("2 selected")).toBeVisible();
  },
};

const undo = { label: "Undo", onClick: fn() };

/** `action` offers what people may want next, such as Undo. The result then stays until closed. */
export const ResultWithUndo: Story = {
  render: () => (
    <WithResult count={0} title="8 words removed" detail="They stay in German." action={undo} />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await expect(undo.onClick).toHaveBeenCalled();
  },
};

const failedReasons = ["Couldn't delete 3 terms", "The glossary is read-only."];
const retry = { label: "Try again", onClick: fn() };

/** When nothing worked, the icon is red, and the rows stay selected for another try. */
export const ResultFailed: Story = {
  render: () => <WithResult count={3} failed reasons={failedReasons} action={retry} />,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("The glossary is read-only.")).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
  },
};

/** Every action has an icon in a color that says what it does: green for a good result, amber for
 * going back, red for turning down. The red button is only for deleting. */
export const Actions: Story = {
  args: {
    children: (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SelectionBarAction icon={<DownloadSimpleIcon />} opensMenu />}
          >
            Export
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem>TMX</DropdownMenuItem>
            <DropdownMenuItem>CSV</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <SelectionBarAction icon={<DoneIcon />} tone="success">
          Approve
        </SelectionBarAction>
        <SelectionBarAction icon={<ArrowCounterClockwiseIcon />} tone="warning">
          Return to draft
        </SelectionBarAction>
        <SelectionBarAction icon={<FailedIcon />} tone="critical">
          Reject
        </SelectionBarAction>
        <SelectionBarAction icon={<TrashIcon />} destructive>
          Delete
        </SelectionBarAction>
      </>
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "TMX" })).toBeVisible());
  },
};

/** On a phone the actions scroll sideways, so the bar never covers much of the list. */
export const Phone: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

const words = Array.from({ length: 30 }, (_, index) => `Entry ${index + 1}`);

function SelectableTable(props: Partial<SelectionBarProps>) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const select = useRangeSelection({
    ids: words,
    selectedCount: selected.size,
    onSelect: (ids, checked) =>
      setSelected((current) => {
        const next = new Set(current);
        for (const id of ids) {
          if (checked) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
  });
  return (
    <Box height="full">
      <Rows spacing="2u">
        <Table frame="outline">
          <TableHeader>
            <TableRow>
              <TableHead width="icon" hideLabel>
                Select
              </TableHead>
              <TableHead>Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {words.map((word) => (
              <TableRow key={word} selected={selected.has(word)}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${word}`}
                    checked={selected.has(word)}
                    onCheckedChange={(checked, { shiftKey }) =>
                      select(word, checked === true, shiftKey)
                    }
                  />
                </TableCell>
                <TableCell>{word}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <SelectionBar
          count={selected.size}
          total={words.length}
          onSelectAll={() => setSelected(new Set(words))}
          onClear={() => setSelected(new Set())}
          {...props}
        >
          {actions}
        </SelectionBar>
      </Rows>
    </Box>
  );
}

/**
 * Right after the list, where it stays at the bottom of the screen. Rows don't move when it
 * arrives. Shift selects every row in between, and Escape clears.
 */
export const UnderAList: Story = {
  render: () => <SelectableTable />,
  play: async ({ canvas }) => {
    const row = (name: string) => canvas.getByRole("checkbox", { name: `Select ${name}` });
    const top = row("Entry 2").getBoundingClientRect().top;
    const user = userEvent.setup();
    await user.click(row("Entry 2"));
    const bar = await canvas.findByRole("toolbar");
    await expect(row("Entry 2").getBoundingClientRect().top).toBe(top);
    await waitFor(() =>
      expect(bar.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );

    await user.keyboard("{Shift>}");
    await user.click(row("Entry 5"));
    await user.keyboard("{/Shift}");
    await waitFor(() => expect(canvas.getByText("4 selected")).toBeVisible());
    await expect(row("Entry 4")).toBeChecked();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(canvas.queryByRole("toolbar")).toBeNull());

    // Clearing starts over, so Shift picks one row, not everything since the last click.
    await user.keyboard("{Shift>}");
    await user.click(row("Entry 8"));
    await user.keyboard("{/Shift}");
    await waitFor(() => expect(canvas.getByText("1 selected")).toBeVisible());

    // The bar goes away with the button, so focus returns to the row it came from.
    await user.click(canvas.getByRole("button", { name: "Clear selection" }));
    await waitFor(() => expect(row("Entry 8")).toHaveFocus());
    await user.click(row("Entry 2"));
  },
};
