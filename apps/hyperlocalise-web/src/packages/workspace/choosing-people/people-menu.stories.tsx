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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";

import { PeopleMenu } from "./people-menu";
import { peopleFixture } from "./people.fixture";

const agent = {
  id: "agent",
  name: "Hyperlocalise agent",
  description: "Translates with AI",
  icon: <AgentAvatar size="xs" />,
};

const meta = {
  title: "Packages/Workspace/Choosing people/People Menu",
  component: PeopleMenu,
  tags: ["autodocs"],
  args: {
    name: "Assignees",
    placeholder: "Assign people",
    people: peopleFixture,
    agent,
    locales: ["de-DE"],
    value: [],
    onValueChange: fn(),
  },
  render: function People(args) {
    const [value, setValue] = useState(args.value);
    return <PeopleMenu {...args} value={value} onValueChange={setValue} />;
  },
} satisfies Meta<typeof PeopleMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const openList = async (canvas: { getByRole: typeof screen.getByRole }) => {
  await userEvent.click(canvas.getByRole("button", { name: /^Assignees:/ }));
  return within(await screen.findByRole("listbox"));
};

/** Who has worked in the job's language comes first, and of them whoever has the most time. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const list = await openList(canvas);
    const names = list.getAllByRole("option").map((option) => option.textContent ?? "");
    const at = (name: string) => names.findIndex((text) => text.includes(name));
    await expect(list.getByText("Has translated into German (Germany)")).toBeInTheDocument();
    await expect(at("Lea Hoffmann")).toBeLessThan(at("Otto Klein"));
    await expect(at("Otto Klein")).toBeLessThan(at("Jonas Weber"));
    // Away now, so after the busiest, but still before people who don't know the language.
    await expect(at("Jonas Weber")).toBeLessThan(at("Greta Lindqvist"));
    await expect(at("Greta Lindqvist")).toBeLessThan(at("Sam Okafor"));
    await expect(list.getByRole("option", { name: /Jonas Weber/ })).toHaveTextContent(
      /11 open jobs.*3 overdue.*2 due soon/,
    );
  },
};

export const ChooseSeveral: Story = {
  play: async ({ canvas }) => {
    const field = canvas.getByRole("button", { name: "Assignees: Assign people" });
    const list = await openList(canvas);
    await userEvent.click(list.getByRole("option", { name: /Lea Hoffmann/ }));
    await userEvent.click(list.getByRole("option", { name: /Otto Klein/ }));
    await expect(field).toHaveAccessibleName(/^Assignees: .*Otto Klein/);
    await userEvent.click(list.getByRole("option", { name: "Clear" }));
    await expect(field).toHaveAccessibleName("Assignees: Assign people");
  },
};

/** Typing a language finds the people who know it. */
export const FindByLanguage: Story = {
  play: async ({ canvas }) => {
    const list = await openList(canvas);
    await userEvent.type(screen.getByRole("combobox"), "swedish");
    await waitFor(() => expect(list.getAllByRole("option")).toHaveLength(2));
    await expect(list.getByRole("option", { name: /Greta Lindqvist/ })).toBeVisible();
    await expect(list.getByRole("option", { name: /Otto Klein/ })).toBeVisible();
  },
};

export const SeveralLanguages: Story = {
  args: { locales: ["de-DE", "fr-FR", "pt-BR"] },
  play: async ({ canvas }) => {
    const list = await openList(canvas);
    await expect(list.getByText("Has translated into these languages")).toBeInTheDocument();
  },
};

export const NobodyKnowsTheLanguage: Story = {
  args: { locales: ["is-IS"] },
  play: async ({ canvas }) => {
    const list = await openList(canvas);
    await expect(list.getByText(/^Nobody has translated into Icelandic/)).toBeInTheDocument();
  },
};

/** Without reports nobody's languages are known, and a connected TMS sends no work either. */
export const NothingKnown: Story = {
  args: {
    agent: null,
    people: peopleFixture.map(({ id, name, email }) => ({ id, name, description: email })),
  },
  play: async ({ canvas }) => {
    const list = await openList(canvas);
    await expect(list.getByText("People")).toBeInTheDocument();
    await expect(list.queryByText(/translated into/)).not.toBeInTheDocument();
  },
};

/** The rows that are known stay, with the reason above them. */
export const PeopleNotLoaded: Story = {
  args: { people: [], error: "Couldn't load members" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Assignees:/ }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load members");
  },
};
