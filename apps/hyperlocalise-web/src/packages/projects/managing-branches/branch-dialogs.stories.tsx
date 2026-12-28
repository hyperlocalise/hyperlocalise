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
import { useEffect, useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import {
  projectBranchesFeatureFixture,
  projectBranchesFixture,
  projectBranchesMainFixture,
  projectBranchesWithHistoryFixture,
  projectBranchesWorstCaseFixture,
} from "./branches.fixture";
import { BranchTitleDialog } from "./branch-title-dialog";
import { DeleteBranchDialog, SyncBranchDialog } from "./branch-questions";
import { MergeBranchDialog } from "./merge-branch-dialog";
import { NewBranchDialog } from "./new-branch-dialog";

const onCreate = fn();
const onMerge = fn();
const onSave = fn();
const onConfirm = fn();

const newBranch: ComponentProps<typeof NewBranchDialog> = {
  open: true,
  onOpenChange: () => undefined,
  branches: projectBranchesFixture,
  pending: false,
  onCreate,
};
const merge: ComponentProps<typeof MergeBranchDialog> = {
  open: true,
  onOpenChange: () => undefined,
  branch: projectBranchesFeatureFixture,
  parent: projectBranchesMainFixture,
  counts: { added: 2, changed: 3, conflicted: 1, removed: 1 },
  pending: false,
  onMerge,
};
const question = {
  open: true,
  onOpenChange: () => undefined,
  branch: projectBranchesFeatureFixture,
  parent: projectBranchesMainFixture,
  pending: false,
  onConfirm,
};

const meta = {
  title: "Packages/Projects/Managing branches/Branch Dialogs",
  // An open dialog would cover the documentation page.
  tags: ["!autodocs"],
  beforeEach: () => {
    for (const mock of [onCreate, onMerge, onSave, onConfirm]) mock.mockClear();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const body = () => within(document.body);
const findDialog = async (name: string) =>
  within(await body().findByRole("dialog", { name }, { timeout: 5000 }));

function MergeWithLateCounts() {
  const [counts, setCounts] = useState<typeof merge.counts>(null);
  useEffect(() => {
    const timer = setTimeout(() => setCounts(merge.counts), 1000);
    return () => clearTimeout(timer);
  }, []);
  return <MergeBranchDialog {...merge} counts={counts} />;
}

export const New: Story = {
  render: () => <NewBranchDialog {...newBranch} branches={projectBranchesWithHistoryFixture} />,
  play: async () => {
    const dialog = await findDialog("New branch");
    await expect(dialog.getByText("Copies 12 files and 86 strings")).toBeInTheDocument();
    const create = dialog.getByRole("button", { name: "Create branch" });
    await userEvent.click(create);
    await expect(await dialog.findByText("Enter a name.")).toBeInTheDocument();

    const name = dialog.getByRole("textbox", { name: "Name" });
    await userEvent.type(name, "feature-checkout");
    await userEvent.click(create);
    await expect(
      await dialog.findByText("A branch with this name is already open."),
    ).toBeInTheDocument();
    await expect(onCreate).not.toHaveBeenCalled();

    // A space becomes a dash.
    await userEvent.type(name, " two");
    await userEvent.click(dialog.getByRole("button", { name: /Copy from/ }));
    await userEvent.click(await body().findByRole("option", { name: /Checkout/ }));
    await expect(await dialog.findByText("Copies 14 files and 91 strings")).toBeInTheDocument();
    await userEvent.click(create);
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({
        name: "feature-checkout-two",
        title: null,
        baseBranchName: "feature-checkout",
      }),
    );
  },
};

export const Creating: Story = {
  render: () => <NewBranchDialog {...newBranch} pending />,
  play: async () => {
    const dialog = await findDialog("New branch");
    await expect(dialog.getByText("Creating the branch")).toBeInTheDocument();
  },
};

export const NotCreated: Story = {
  render: () => (
    <NewBranchDialog
      {...newBranch}
      failure={
        <FailureNotice
          title="Couldn't create the branch"
          reason="A branch with this name already exists."
        />
      }
    />
  ),
  play: async () => {
    const dialog = await findDialog("New branch");
    await expect(dialog.getByRole("alert")).toHaveTextContent("already exists");
  },
};

export const Title: Story = {
  render: () => (
    <BranchTitleDialog
      open
      onOpenChange={() => undefined}
      branch={projectBranchesFeatureFixture}
      pending={false}
      onSave={onSave}
    />
  ),
  play: async () => {
    const dialog = await findDialog("Title of feature-checkout");
    await userEvent.clear(dialog.getByRole("textbox", { name: "Title" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  },
};

export const Merge: Story = {
  render: () => <MergeBranchDialog {...merge} />,
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    for (const count of ["2 added", "3 changed", "1 conflicted", "1 removed"]) {
      await expect(dialog.getByText(count)).toBeInTheDocument();
    }
    await expect(dialog.getByText(/keeps main's text/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Hide them on main too" }));
    await userEvent.click(dialog.getByRole("button", { name: "Merge branch" }));
    await waitFor(() =>
      expect(onMerge).toHaveBeenCalledWith({ strategy: "use_base", propagateRemovals: true }),
    );
  },
};

/** Without conflicts there is nothing to choose. */
export const MergeNothingChanged: Story = {
  render: () => (
    <MergeBranchDialog {...merge} counts={{ added: 0, changed: 0, conflicted: 0, removed: 0 }} />
  ),
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    await expect(dialog.getByText("Nothing changed yet")).toBeInTheDocument();
    await expect(dialog.getByText("No string changed on both branches.")).toBeInTheDocument();
    await expect(dialog.queryByRole("combobox")).not.toBeInTheDocument();
  },
};

export const MergeLoading: Story = {
  render: () => <MergeBranchDialog {...merge} counts={null} />,
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    await expect(dialog.getByRole("button", { name: "Merge branch" })).toBeDisabled();
  },
};

/** Nobody presses a button that has just moved. */
export const MergeCountsArrive: Story = {
  render: () => <MergeWithLateCounts />,
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    const box = () => document.querySelector("[role=dialog]") as HTMLElement;
    await expect(dialog.getByText("Comparing with main")).toBeInTheDocument();
    const height = box().offsetHeight;
    await dialog.findByText(/keeps main's text/);
    await expect(Math.abs(box().offsetHeight - height)).toBeLessThanOrEqual(1);
  },
};

/** Nobody merges without having seen what changes. */
export const MergeCountsFailed: Story = {
  render: () => (
    <MergeBranchDialog
      {...merge}
      counts={null}
      countsError={{ reason: "The server took too long.", onRetry: onConfirm }}
    />
  ),
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    await expect(dialog.getByRole("button", { name: "Merge branch" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Try again" }));
    await expect(onConfirm).toHaveBeenCalledOnce();
  },
};

export const Merging: Story = {
  render: () => <MergeBranchDialog {...merge} pending />,
  play: async () => {
    const dialog = await findDialog("Merge Checkout into main");
    await expect(dialog.getByText("Merging the branch")).toBeInTheDocument();
  },
};

/** The dialog stays open until the branch is synced, which takes minutes for a large one. */
export const Syncing: Story = {
  render: () => <SyncBranchDialog {...question} pending />,
  play: async () => {
    const dialog = within(
      await body().findByRole("alertdialog", { name: "Sync Checkout from main?" }),
    );
    await expect(dialog.getByText("Syncing the branch")).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  },
};

export const Delete: Story = {
  render: () => <DeleteBranchDialog {...question} />,
  play: async () => {
    const dialog = within(await body().findByRole("alertdialog", { name: "Delete Checkout?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete branch" }));
    await expect(onConfirm).toHaveBeenCalledOnce();
  },
};

export const DeleteRefused: Story = {
  render: () => <DeleteBranchDialog {...question} error="Delete or merge child branches first." />,
  play: async () => {
    await expect(await body().findByRole("alert")).toHaveTextContent("child branches");
  },
};

/** What was typed or chosen last time is gone when a dialog opens again. */
export const StartsAgain: Story = {
  render: function Render() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <NewBranchDialog {...newBranch} open={open} onOpenChange={setOpen} />
      </>
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open" }));
    let dialog = await findDialog("New branch");
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "old");
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await userEvent.click(await body().findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(body().queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(canvas.getByRole("button", { name: "Open" }));
    dialog = await findDialog("New branch");
    await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("");
  },
};

const [worstMain, worstLong] = projectBranchesWorstCaseFixture;

export const NewWorstCase: Story = {
  render: () => (
    <NewBranchDialog
      {...newBranch}
      branches={projectBranchesWorstCaseFixture}
      from={worstLong}
      pending
    />
  ),
};

export const MergeWorstCase: Story = {
  render: () => (
    <MergeBranchDialog
      {...merge}
      branch={worstLong!}
      parent={{ ...worstMain!, title: worstLong!.title }}
      counts={{ added: 1_284_331, changed: 128_433, conflicted: 12_480, removed: 1_248 }}
    />
  ),
};

export const SyncWorstCase: Story = {
  render: () => <SyncBranchDialog {...question} branch={worstLong!} pending />,
};
