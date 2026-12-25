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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { PageShell } from "@/components/ui/page-shell";

import { ConceptListStore } from "./concept-list-store";
import { GlossaryConceptList } from "./glossary-concept-list";
import {
  conceptAuthorsFixture,
  conceptLanguagesFixture,
  conceptsFixture,
} from "./glossary-concepts.fixture";
import { useConceptBulkActions } from "./use-concept-bulk-actions";

type ExampleProps = Omit<ComponentProps<typeof GlossaryConceptList>, "store" | "bulk"> &
  Pick<Parameters<typeof useConceptBulkActions>[0], "onDeleteConcept" | "onChangeTermStatus">;

/** The list with the two things the app keeps for it. */
function Example({ onDeleteConcept, onChangeTermStatus, ...props }: ExampleProps) {
  const [store] = useState(() => new ConceptListStore());
  const bulk = useConceptBulkActions({
    store,
    onDeleteConcept,
    onChangeTermStatus,
    onChanged: async () => {},
  });
  return (
    <PageShell>
      <GlossaryConceptList {...props} store={store} bulk={bulk} />
    </PageShell>
  );
}

const meta = {
  title: "Packages/Glossaries/Browsing concepts/List",
  component: Example,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    glossaryName: "Product terminology",
    sourceLanguage: conceptLanguagesFixture[0]!,
    languages: conceptLanguagesFixture,
    authors: conceptAuthorsFixture,
    concepts: conceptsFixture,
    pageSize: 10,
    total: 2,
    usageStatusCounts: { preferred: 2, admitted: 1, forbidden: 1 },
    nextCursor: null,
    loaded: true,
    isFetching: false,
    refreshing: false,
    onRetry: fn(),
    canContribute: true,
    canManage: true,
    onDeleteConcept: fn(async () => {}),
    onChangeTermStatus: fn(async () => {}),
    onOpen: fn(),
    onAdd: fn(),
    onImport: fn(),
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Sign in" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Shopping cart" }));
    const bar = canvas.getByRole("toolbar", { name: "Actions for selected rows" });
    await userEvent.click(within(bar).getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete 2 concepts?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete 2 concepts" }));
    await waitFor(() => expect(args.onDeleteConcept).toHaveBeenCalledTimes(2));
    await expect(await canvas.findByText("Deleted 2 concepts")).toBeInTheDocument();
  },
};

/** For people who can only read the glossary. */
export const ReadOnly: Story = { args: { canContribute: false, canManage: false } };

export const Empty: Story = { args: { concepts: [], total: 0, usageStatusCounts: {} } };

export const NotLoaded: Story = {
  args: { concepts: [], total: 0, loaded: false, loadError: "The connection was lost." },
};
