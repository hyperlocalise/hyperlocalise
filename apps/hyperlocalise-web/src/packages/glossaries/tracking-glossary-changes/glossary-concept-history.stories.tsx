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
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show 4 more changes" }));
    await userEvent.click(canvas.getAllByRole("button", { name: /^Restore/ })[0]!);
    await waitFor(() => expect(args.onRestore).toHaveBeenCalledWith("event-status"));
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
    await userEvent.click(canvas.getAllByRole("button", { name: /^Restore/ })[0]!);
    const failure = await canvas.findByRole("alert");
    await expect(canvas.getAllByRole("article")[0]).toContainElement(failure);
  },
};

export const Empty: Story = { args: { events: [] } };
