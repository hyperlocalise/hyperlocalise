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
import { useState, type ComponentProps } from "react";
import { expect, fn, waitFor } from "storybook/test";

import { GlossaryConceptHistory, NO_CONCEPT_HISTORY_FILTERS } from "./glossary-concept-history";
import { glossaryHistoryFixture } from "./glossary-history.fixture";

type ExampleProps = Omit<
  ComponentProps<typeof GlossaryConceptHistory>,
  "filters" | "onFiltersChange"
>;

function Example(props: ExampleProps) {
  const [filters, setFilters] = useState(NO_CONCEPT_HISTORY_FILTERS);
  return <GlossaryConceptHistory {...props} filters={filters} onFiltersChange={setFilters} />;
}

const meta = {
  title: "Packages/Glossaries/Tracking glossary changes/Concept history",
  component: Example,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    conceptName: "Agency",
    backLink: <a href="/org/acme/glossaries/glossary-1/concepts/concept-1" />,
    languages: ["en-US", "fr-FR"],
    events: glossaryHistoryFixture.filter((event) => event.conceptId !== null),
    loading: false,
    retrying: false,
    onRetry: fn(),
    hasMore: false,
    loadingMore: false,
    onLoadMore: fn(),
    canRestore: true,
    onRestore: fn(async () => {}),
    onCompare: fn(),
    now: Date.parse("2026-08-19T15:00:00.000Z"),
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    // The newest change of each thing has Undo. The ones it replaced can come back.
    await userEvent.click(canvas.getAllByRole("button", { name: "Undo" })[0]!);
    await waitFor(() => expect(args.onRestore).toHaveBeenCalledWith("event-status", "undo"));
    const restore = canvas.getAllByRole("button", { name: "Restore this version" });
    await expect(restore).toHaveLength(5);
    await waitFor(() => expect(restore[0]).toBeEnabled());
    await userEvent.click(restore[0]!);
    await waitFor(() =>
      expect(args.onRestore).toHaveBeenCalledWith("event-definition-1", "version"),
    );
    await expect(canvas.getByRole("button", { name: "Restore the term" })).toBeVisible();
  },
};

/** The notice shows in the change that could not be undone. */
export const NotRestored: Story = {
  args: {
    onRestore: fn(async () => {
      throw new Error("Only the Product team can change this glossary.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const [undo] = canvas.getAllByRole("button", { name: "Undo" });
    await userEvent.click(undo!);
    const failure = await canvas.findByRole("alert");
    await expect(undo!.closest("li")).toContainElement(failure);
  },
};

export const Empty: Story = { args: { events: [] } };
