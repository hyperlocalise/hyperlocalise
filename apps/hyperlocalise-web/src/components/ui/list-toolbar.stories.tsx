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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "./button";
import { Rows } from "./layout/rows";
import { ListEnd } from "./list-end";
import { ListToolbar } from "./list-toolbar";
import { Stat, StatGroup } from "./stat";
import { ViewToolbarViews } from "./view-toolbar";

const views = [
  { id: "all", kind: "system" as const, label: "All jobs" },
  { id: "review", kind: "system" as const, label: "Needs review" },
];

const meta = {
  title: "UI/ListToolbar",
  component: ListToolbar,
  args: {
    title: "Jobs",
    search: { value: "", onChange: () => {}, placeholder: "Job, project or language…" },
    actions: <Button>New job</Button>,
  },
  render: function Toolbar(args) {
    const [search, setSearch] = useState("");
    const [view, setView] = useState("all");
    return (
      <ListToolbar
        {...args}
        views={
          args.views ?? (
            <ViewToolbarViews views={views} selectedViewId={view} onSelectView={setView} />
          )
        }
        search={args.search ? { ...args.search, value: search, onChange: setSearch } : undefined}
      />
    );
  },
} satisfies Meta<typeof ListToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Beside views, the search field opens from its icon. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await userEvent.type(await canvas.findByRole("searchbox"), "checkout");
    await expect(canvas.getByRole("searchbox")).toHaveValue("checkout");
  },
};

/** Without views, the search field starts the line. */
export const WithoutViews: Story = { render: (args) => <ListToolbar {...args} /> };

/** A whole list page: figures, one line, the list, and its end. */
export const Page: Story = {
  render: (args) => (
    <Rows spacing="2u">
      <StatGroup minColumns={2}>
        <Stat label="Open" value="42" />
        <Stat label="Overdue" value="3" tone="critical" />
      </StatGroup>
      <ListToolbar
        {...args}
        views={<ViewToolbarViews views={views} selectedViewId="all" onSelectView={() => {}} />}
      />
      <ListEnd things="jobs" shown={50} total={128} onShowMore={() => {}} />
    </Rows>
  ),
};
