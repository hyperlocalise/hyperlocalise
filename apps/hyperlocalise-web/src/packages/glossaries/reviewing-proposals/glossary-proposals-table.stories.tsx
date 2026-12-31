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
import { expect, fn, waitFor, within } from "storybook/test";

import type { GlossaryProposal } from "./glossary-proposal";
import { GlossaryProposalsTable } from "./glossary-proposals-table";

const PROPOSALS: GlossaryProposal[] = [
  {
    termId: "term-1",
    primaryTerm: "Agency",
    kind: "add_term",
    term: "Agence",
    locale: "fr-FR",
    status: "preferred",
    forbidden: false,
    source: "contributor",
    reason: "The client uses this word on its website.",
    proposedBy: { userId: "user-1", displayName: "Ada Lovelace", avatarUrl: null },
    createdAt: "2026-08-19T12:00:00.000Z",
  },
  {
    termId: "term-2",
    primaryTerm: "Workspace",
    kind: "new_concept",
    term: "Arbeitsbereich",
    locale: "de-DE",
    status: "draft",
    forbidden: false,
    source: "qa_check",
    reason: null,
    proposedBy: null,
    createdAt: "2026-08-18T09:00:00.000Z",
  },
];

const meta = {
  title: "Packages/Glossaries/Reviewing proposals/Table",
  component: GlossaryProposalsTable,
  parameters: { layout: "padded" },
  args: {
    proposals: PROPOSALS,
    total: 128,
    status: "ready",
    retrying: false,
    onRetry: fn(),
    canReview: true,
    hasMore: false,
    loadingMore: false,
    onLoadMore: fn(),
    onReview: fn(async ({ termIds }) => ({ reviewedTermIds: termIds, skippedTermIds: [] })),
  },
} satisfies Meta<typeof GlossaryProposalsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A decision made in a row shows on that row. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Approve.*Agence/ }));
    await expect(args.onReview).toHaveBeenCalledWith({ termIds: ["term-1"], decision: "approve" });
    const row = canvas.getByRole("row", { name: /Agence/ });
    await waitFor(() => expect(within(row).getByText("Approved")).toBeVisible());
  },
};

export const NotReviewed: Story = {
  args: {
    onReview: fn(async () => {
      throw new Error("You can no longer review this glossary.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Approve.*Agence/ }));
    const failure = await canvas.findByText("You can no longer review this glossary.");
    // Right under the row of the term.
    await expect(canvas.getByRole("row", { name: /Agence/ }).nextElementSibling).toContainElement(
      failure,
    );
  },
};

export const ReadOnly: Story = { args: { canReview: false } };

export const Empty: Story = { args: { proposals: [] } };

export const NotLoaded: Story = {
  args: { proposals: [], status: "failed", loadError: "The connection was lost." },
};

export const Loading: Story = { args: { proposals: [], status: "loading" } };
