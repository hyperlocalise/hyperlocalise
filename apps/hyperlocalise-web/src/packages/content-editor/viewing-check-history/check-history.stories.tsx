"use client";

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
import { expect, fn } from "storybook/test";

import { changePlanFixture } from "@/components/ui/plan-limit.fixture";
import { PlanHistoryNotice } from "@/components/ui/plan-limit";

import { CheckHistory, type CheckHistoryState } from "./check-history-list";
import type { QaSegmentHistoryFinding, QaSegmentHistoryPage } from "./check-history-page";

const missingName: QaSegmentHistoryFinding = {
  id: "finding-1",
  checkType: "placeholder_mismatch",
  severity: "error",
  status: "open",
  message: "The translation is missing {name}.",
  origin: "automatic",
  targetText: "Bonjour",
  ignoreReason: null,
  reviewedBy: null,
  reviewedAt: null,
  mqmDimension: null,
  mqmSubcategory: null,
  mqmSeverity: null,
};

const page: QaSegmentHistoryPage = {
  translationKeyId: "0b6f5f7e-3c1e-4f39-9d4c-7a3b6f2e1d10",
  targetLocale: "fr",
  nextCursor: null,
  runs: [
    {
      id: "run-2",
      source: "scheduled",
      sourceRef: null,
      startedAt: "2026-12-04T00:00:00Z",
      completedAt: "2026-12-04T00:05:00Z",
      coverage: "passed",
      notCheckedReason: null,
      findings: [],
    },
    {
      id: "run-1",
      source: "manual",
      sourceRef: null,
      startedAt: "2026-12-02T00:00:00Z",
      completedAt: "2026-12-02T00:05:00Z",
      coverage: "issues",
      notCheckedReason: null,
      findings: [missingName],
    },
  ],
  revisions: [
    {
      id: "rev-2",
      text: "Bonjour {name}",
      status: "draft",
      provenance: "manual",
      origin: "human",
      actorKind: "user",
      actor: "Grace Hopper",
      jobId: null,
      createdAt: "2026-12-03T10:00:00Z",
      qaCheck: { checkedBy: "server", failed: [], overridden: false },
    },
    {
      id: "rev-1",
      text: "Bonjour",
      status: "draft",
      provenance: "manual",
      origin: "human",
      actorKind: "user",
      actor: "Alan Turing",
      jobId: null,
      createdAt: "2026-12-01T10:00:00Z",
      qaCheck: {
        checkedBy: "server",
        failed: [{ id: "missing-placeholder", status: "fail" }],
        overridden: true,
      },
    },
  ],
};

const loaded: CheckHistoryState = {
  pages: [page],
  isPending: false,
  isError: false,
  hasMore: true,
  isLoadingMore: false,
  onLoadMore: fn(),
  onRetry: fn(),
};

const meta = {
  title: "CAT/Check history",
  component: CheckHistory,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    history: loaded,
    checkLabel: (type) => (type === "placeholder_mismatch" ? "Placeholders" : type),
  },
} satisfies Meta<typeof CheckHistory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Bonjour {name}")).toBeVisible();
    await expect(canvas.getAllByText("Placeholders")).toHaveLength(2);
  },
};

/** On a plan with a limited history, the text of older versions is left out and their scans stay. */
export const LimitedHistory: Story = {
  args: {
    history: {
      ...loaded,
      hasMore: false,
      pages: [{ ...page, revisions: page.revisions.slice(0, 1), olderHidden: true }],
    },
    olderNotice: <PlanHistoryNotice days={7} wayOut={changePlanFixture} />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Older versions")).toBeVisible();
    await expect(canvas.queryByText("Bonjour")).toBeNull();
    await expect(canvas.getByText("Your plan shows the last 7 days of activity")).toBeVisible();
  },
};

/** What someone fixed or chose to ignore keeps its status, as a circle and a word. */
export const Settled: Story = {
  args: {
    history: {
      ...loaded,
      pages: [
        {
          ...page,
          runs: page.runs.map((run) =>
            run.id === "run-1"
              ? {
                  ...run,
                  findings: [
                    { ...missingName, status: "resolved" },
                    { ...missingName, id: "finding-2", status: "ignored" },
                  ],
                }
              : run,
          ),
        },
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Resolved")).toBeVisible();
    await expect(canvas.getByText("Ignored")).toBeVisible();
  },
};

export const Loading: Story = {
  args: { history: { ...loaded, pages: undefined, isPending: true } },
};

export const Failed: Story = { args: { history: { ...loaded, pages: undefined, isError: true } } };

export const NeverChecked: Story = { args: { history: { ...loaded, pages: [], hasMore: false } } };
