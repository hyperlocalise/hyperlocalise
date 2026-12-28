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
import { ClockIcon, GithubLogoIcon } from "@phosphor-icons/react";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { AutomationIconTile } from "./automation-icon-tile";

const meta = {
  title: "Packages/Automations/Tracking automations/Icon tile",
  component: AutomationIconTile,
  tags: ["autodocs"],
  args: { tone: "trigger", children: <ClockIcon aria-hidden className="size-4" /> },
} satisfies Meta<typeof AutomationIconTile>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What starts an automation. */
export const Default: Story = {};

/** Part of Hyperlocalise, usable without an outside connection. */
export const BuiltIn: Story = {
  args: { tone: "builtIn", children: <UnicornIcon className="size-4" /> },
};

/** An outside service keeps its own colour on a plain tile. */
export const External: Story = {
  args: { tone: "external", children: <GithubLogoIcon aria-hidden className="size-4" /> },
};

/** In a list, each automation keeps one colour, picked from its id. */
export const ColorFromId: Story = {
  args: { tone: undefined, colorSeed: "validate" },
};
