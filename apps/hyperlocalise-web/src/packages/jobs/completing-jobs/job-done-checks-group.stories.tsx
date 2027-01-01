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
import { expect } from "storybook/test";

import { StatusPanel } from "@/components/ui/status-panel";

import { JobDoneChecksGroup, type PanelLinkRenderer } from "./job-done-checks-group";

const link =
  (href: string): PanelLinkRenderer =>
  ({ className, children }) => (
    <a href={href} className={className}>
      {children}
    </a>
  );

const meta = {
  title: "Packages/Jobs/Completing jobs/Before it is done",
  component: JobDoneChecksGroup,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <StatusPanel aria-label="Job">
          <Story />
        </StatusPanel>
      </div>
    ),
  ],
  args: {
    checks: { untranslatedStrings: 12, mustFixFindings: 2, openQueries: 7 },
    queries: [
      {
        id: "1",
        title: "Should “Cart” be formal here?",
        status: "open",
        assigneeUserId: "user_mia",
        assignee: "Mia Chen",
      },
      {
        id: "2",
        title: "What does “Hold” mean on the order page, pause or keep?",
        status: "in_progress",
        assigneeUserId: null,
        assignee: null,
      },
    ],
    renderUntranslatedLink: link("#untranslated"),
    renderMustFixLink: link("#qa"),
    renderQueriesLink: link("#queries"),
    renderQueryLink: (id) => link(`#query-${id}`),
  },
} satisfies Meta<typeof JobDoneChecksGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WorkLeft: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "12 left" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "5 more queries" })).toBeVisible();
  },
};

/** Nothing stops Mark done. */
export const Clear: Story = {
  args: { checks: { untranslatedStrings: 0, mustFixFindings: 0, openQueries: 0 }, queries: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvas.getAllByText("None")).toHaveLength(3);
  },
};

/** Someone who may not read the project's queries still sees how many are open. */
export const CountOnly: Story = { args: { queries: [] } };
