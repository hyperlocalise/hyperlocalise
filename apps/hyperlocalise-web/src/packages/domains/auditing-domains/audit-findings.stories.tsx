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
import { expect, fn } from "storybook/test";

import { AuditFindings } from "./audit-findings";
import { storyAuditDetail } from "./auditing-domains.fixture";
import { ALL_AUDIT_FINDINGS } from "./domain-audit-run";

const meta = {
  title: "Packages/Domains/Auditing domains/Audit findings",
  component: AuditFindings,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    detail: storyAuditDetail,
    comparesRuns: true,
    filter: ALL_AUDIT_FINDINGS,
    onFilterChange: () => {},
    onShowMore: fn(),
  },
  render: function Findings(args) {
    const [filter, setFilter] = useState(args.filter);
    return <AuditFindings {...args} filter={filter} onFilterChange={setFilter} />;
  },
} satisfies Meta<typeof AuditFindings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The next findings go below the first ones, and one check shows only its own. */
export const OneCheck: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Show \d+ more$/ }));
    await expect(args.onShowMore).toHaveBeenCalled();
    await userEvent.click(canvas.getAllByRole("button", { name: "View issues" })[0]!);
    await expect(canvas.getByRole("button", { name: "Show all checks" })).toBeInTheDocument();
  },
};

/** The first run of a domain has nothing to compare with. */
export const FirstRun: Story = { args: { comparesRuns: false } };

export const NothingFound: Story = {
  args: { detail: { ...storyAuditDetail, findings: [], findingsTotal: 0 } },
};
