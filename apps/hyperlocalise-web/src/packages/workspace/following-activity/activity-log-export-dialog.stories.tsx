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
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, waitFor } from "storybook/test";

import { PlanFeatureNotice } from "@/components/ui/plan-limit";
import { changePlanFixture } from "@/components/ui/plan-limit.fixture";

import { ActivityLogExportDialog, type ActivityLogExport } from "./activity-log-export-dialog";

const ready: ActivityLogExport = {
  id: "export_1",
  status: "succeeded",
  from: "2025-12-01T00:00:00Z",
  to: "2026-12-01T00:00:00Z",
  createdByName: "Mina Chen",
  expiresAt: "2026-12-08T09:01:00Z",
  rows: 48_210,
  bytes: 9_437_184,
  error: null,
};

const running: ActivityLogExport = {
  ...ready,
  id: "export_2",
  status: "running",
  from: "2026-11-01T00:00:00Z",
  expiresAt: null,
  rows: null,
  bytes: null,
};

const failed: ActivityLogExport = {
  ...running,
  id: "export_3",
  status: "failed",
  from: "2024-01-01T00:00:00Z",
  error: "The file would be too large. Choose fewer days.",
};

const meta = {
  title: "Packages/Workspace/Following activity/Activity log export dialog",
  component: ActivityLogExportDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    exports: [],
    historyDays: null,
    onExport: fn<(range: { from: string; to: string }) => Promise<void>>(async () => undefined),
    onDownload: fn<(exportId: string) => Promise<void>>(async () => undefined),
    now: Date.parse("2026-12-01T12:00:00Z"),
  },
} satisfies Meta<typeof ActivityLogExportDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(args.onExport).toHaveBeenCalledOnce());
  },
};

/** One file is ready, and one that was too large failed. */
export const RecentExports: Story = {
  args: { exports: [ready, failed] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Download/ }));
    await expect(args.onDownload).toHaveBeenCalledWith("export_1");
  },
};

/** The workspace makes one file at a time. */
export const Preparing: Story = {
  args: { exports: [running, ready] },
  play: async () => {
    await waitFor(() => expect(screen.getByText("Preparing")).toBeVisible());
    await expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  },
};

export const StartFails: Story = {
  args: {
    onExport: fn(async () => {
      throw new Error("We can't check your plan right now. Try again in a few minutes.");
    }),
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(screen.getByText("Couldn't export the activity log")).toBeVisible());
  },
};

/** A plan without exports, which can still download the file from the plan before. */
export const NotInPlan: Story = {
  args: {
    exports: [ready],
    unavailable: (
      <PlanFeatureNotice
        feature="activity_log_export"
        icon={<ClockCounterClockwiseIcon />}
        plan="Growth"
        neededPlan="Enterprise"
        wayOut={changePlanFixture}
      />
    ),
  },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByText("Activity log export comes with Enterprise")).toBeVisible(),
    );
    await expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
  },
};
