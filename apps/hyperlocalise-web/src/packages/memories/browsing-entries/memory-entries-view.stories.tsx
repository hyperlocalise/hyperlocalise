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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useSelectionResult } from "@/components/ui/selection-result";
import { memoryEntriesFixture } from "@/packages/memories/describing-entries/memory-entry.fixture";

import { MemoryEntriesView } from "./memory-entries-view";

type ViewProps = Parameters<typeof MemoryEntriesView>[0];

const loaded = {
  isLoading: false,
  isFetching: false,
  isSuccess: true,
  error: null,
  onRetry: fn(),
};

/** Keeps the selection, as the app's store does. */
function View(props: Omit<ViewProps, "selection" | "result"> & { initialIds?: string[] }) {
  const { initialIds = [], ...view } = props;
  const [ids, setIds] = useState(initialIds);
  const [allMatching, setAllMatching] = useState(false);
  const result = useSelectionResult();
  return (
    <MemoryEntriesView
      {...view}
      result={result}
      selection={{
        selectedEntryIds: ids,
        allMatchingSelected: allMatching,
        toggleEntryId: (id, selected) => {
          setAllMatching(false);
          setIds((current) =>
            selected ? [...current, id] : current.filter((other) => other !== id),
          );
        },
        setVisibleSelection: (visible, selected) => {
          setAllMatching(false);
          setIds(selected ? visible : []);
        },
        selectAllMatching: () => setAllMatching(true),
        clearSelection: () => {
          setAllMatching(false);
          setIds([]);
        },
      }}
    />
  );
}

const meta = {
  title: "Packages/Memories/Browsing entries/Entries",
  component: View,
  args: {
    controls: null,
    query: loaded,
    entries: memoryEntriesFixture,
    total: 128,
    entryCount: 4200,
    usage: { countedSince: "2026-01-05T00:00:00.000Z", unusedKnownFrom: null },
    filters: {},
    isFiltered: true,
    onFiltersChange: fn(),
    pageKey: "first",
    paging: {
      hasNext: true,
      hasPrevious: false,
      isPastFirst: false,
      onNext: fn(),
      onPrevious: fn(),
    },
    notice: null,
    onOpenEntry: fn(),
    canEdit: true,
    canReview: true,
    canDelete: true,
    canExport: true,
    busy: false,
    reviewRun: null,
    failure: null,
    onClearFailure: fn(),
    onReview: fn(),
    onExport: fn(),
    onDelete: fn(),
    onDeleteEntry: fn(async () => undefined),
    onEntryDeleted: fn(),
  },
} satisfies Meta<typeof View>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => <View {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Next" }));
    await expect(args.paging.onNext).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Delete account" }));
    await expect(args.onOpenEntry).toHaveBeenCalledWith(memoryEntriesFixture[3]);
  },
};

/** The bar offers what the person may do with the selected entries. */
export const Selected: Story = {
  args: { initialIds: ["checkout", "basket"] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await expect(args.onReview).toHaveBeenCalledWith("approved");
  },
};

/** An action that stopped half way ends the selection, so its failure shows above the entries. */
export const FailedHalfWay: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't update the selected entries."
        reason="2,000 entries were updated before this failed: The memory is busy."
      />
    ),
  },
};

/** The deleted row says so for a moment before the list closes the gap. */
export const DeleteEntry: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: /Actions for/ })[1]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: /Delete/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: /Delete/ }));
    await waitFor(() => expect(args.onEntryDeleted).toHaveBeenCalled());
    await expect(args.onDeleteEntry).toHaveBeenCalledWith(memoryEntriesFixture[1]);
  },
};

export const Empty: Story = {
  args: {
    entries: [],
    total: 0,
    entryCount: 0,
    isFiltered: false,
    emptyActions: <Button size="sm">Add entry</Button>,
  },
};

export const NothingFound: Story = { args: { entries: [], total: 0 } };

export const Loading: Story = {
  args: {
    query: { ...loaded, isLoading: true, isFetching: true, isSuccess: false },
    entries: [],
    total: 0,
  },
};

export const NotLoaded: Story = {
  args: {
    query: { ...loaded, isSuccess: false, error: "Couldn't load entries." },
    entries: [],
    total: 0,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(loaded.onRetry).toHaveBeenCalled();
  },
};

/** Without a right to change anything there are no checkboxes and no menus. */
export const ReadOnly: Story = {
  args: { canEdit: false, canReview: false, canDelete: false, canExport: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("checkbox")).toBeNull();
  },
};
