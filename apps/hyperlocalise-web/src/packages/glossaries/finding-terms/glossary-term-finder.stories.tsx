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

import { GlossaryTermFinder } from "./glossary-term-finder";
import {
  DEFAULT_GLOSSARY_TERM_SEARCH,
  type GlossaryTermCandidate,
  type LoadedPart,
} from "./glossary-term-search";

function loaded<Data>(data: Data): LoadedPart<Data> {
  return { data, error: null, loading: false, onRetry: fn() };
}

function candidate(term: string, occurrences: number): GlossaryTermCandidate {
  return {
    term,
    occurrences,
    examples: ["Open the ", "Share your "].map((before) => ({
      before,
      match: term,
      after: " with your team",
      projectName: "Marketing site",
      sourcePath: "en.json",
    })),
  };
}

type ExampleProps = Omit<
  ComponentProps<typeof GlossaryTermFinder>,
  "search" | "onSearchChange" | "ignoredOpen" | "onIgnoredOpenChange"
>;

function Example(props: ExampleProps) {
  const [search, setSearch] = useState(DEFAULT_GLOSSARY_TERM_SEARCH);
  const [ignoredOpen, setIgnoredOpen] = useState(false);
  return (
    <GlossaryTermFinder
      {...props}
      search={search}
      onSearchChange={setSearch}
      ignoredOpen={ignoredOpen}
      onIgnoredOpenChange={setIgnoredOpen}
    />
  );
}

const meta = {
  title: "Packages/Glossaries/Finding terms/Finder",
  component: Example,
  parameters: { layout: "padded" },
  args: {
    projects: loaded([
      { projectId: "project-1", projectName: "Marketing site" },
      { projectId: "project-2", projectName: "Help center" },
    ]),
    files: ["en.json", "help/getting-started.md"],
    filesFailed: false,
    found: loaded({
      candidates: [candidate("dashboard", 24), candidate("workspace", 9)],
      total: 2,
      ignoredCount: 1,
      scannedStrings: 480,
      truncated: false,
    }),
    outdated: false,
    canReview: true,
    onManageProjects: fn(),
    onAdd: fn(async (terms) => ({ added: terms.length, skipped: 0, proposed: false })),
    onIgnore: fn(async () => {}),
    onRestore: fn(async () => {}),
    ignored: loaded([
      { term: "click here", ignoredAt: "2026-08-19T12:00:00.000Z", ignoredBy: "Ada Lovelace" },
    ]),
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An ignored term keeps its row, with a way back. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Ignore.*dashboard/ }));
    await expect(args.onIgnore).toHaveBeenCalledWith(["dashboard"]);
    const row = canvas.getByRole("row", { name: /dashboard/ });
    await userEvent.click(await within(row).findByRole("button", { name: /^Undo/ }));
    await waitFor(() => expect(args.onRestore).toHaveBeenCalledWith(["dashboard"]));
  },
};

export const IgnoredTerms: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /ignored/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByText("click here")).toBeVisible());
  },
};

export const NotAdded: Story = {
  args: {
    onAdd: fn(async () => {
      throw new Error("You can no longer change this glossary.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Add.*workspace/ }));
    const failure = await canvas.findByText("You can no longer change this glossary.");
    // Right under the row of the term.
    await expect(
      canvas.getByRole("row", { name: /workspace/ }).nextElementSibling,
    ).toContainElement(failure);
  },
};

export const NothingFound: Story = {
  args: {
    found: loaded({
      candidates: [],
      total: 0,
      ignoredCount: 0,
      scannedStrings: 480,
      truncated: false,
    }),
  },
};

export const NoProjects: Story = { args: { projects: loaded([]) } };
