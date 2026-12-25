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
import { expect, fn, screen, userEvent } from "storybook/test";

import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";

import { PeopleMenu } from "./people-menu";

const meta = {
  title: "Components/People Menu",
  component: PeopleMenu,
  tags: ["autodocs"],
  args: {
    name: "Assignees",
    placeholder: "Assign people",
    choices: [
      {
        id: "agent",
        name: "Hyperlocalise agent",
        description: "Translates with AI",
        icon: <AgentAvatar size="xs" />,
      },
      { id: "mina", name: "Mina Chen", description: "mina@example.com" },
      { id: "otto", name: "Otto Berg", description: "otto@example.com" },
      {
        id: "aleksandra",
        name: "Aleksandra Wiśniewska-Kowalczyk",
        description: "aleksandra.wisniewska-kowalczyk@northwind-holdings.example.com",
      },
    ],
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

export const Default: Story = {
  play: async ({ canvas }) => {
    const field = canvas.getByRole("button", { name: "Assignees: Assign people" });
    await userEvent.click(field);
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Berg/ }));
    await expect(field).toHaveAccessibleName("Assignees: Mina Chen, Otto Berg");
    await userEvent.click(await screen.findByRole("option", { name: "Clear" }));
    await expect(field).toHaveAccessibleName("Assignees: Assign people");
  },
};

/** The rows that are known stay, with the reason above them. */
export const PeopleNotLoaded: Story = {
  args: { choices: [meta.args.choices[0]!], error: "Couldn't load members" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Assignees:/ }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load members");
  },
};
