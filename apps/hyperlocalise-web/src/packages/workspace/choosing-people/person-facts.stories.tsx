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

import { peopleFixture } from "./people.fixture";
import { fullBarOf } from "./person-choice";
import { PersonFactsLine, PersonLanguages, PersonMenuRow } from "./person-facts";

const meta = {
  title: "Packages/Workspace/Choosing people/Person facts",
  component: PersonFactsLine,
  subcomponents: { PersonLanguages, PersonMenuRow },
  tags: ["autodocs"],
  args: { facts: peopleFixture[3]!, full: fullBarOf(peopleFixture) },
} satisfies Meta<typeof PersonFactsLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Busy: Story = {};

export const Free: Story = { args: { facts: peopleFixture[4]! } };

/** The job's language comes first, and the rest shows on hover. */
export const Languages: Story = {
  render: () => <PersonLanguages languages={peopleFixture[1]!.languages} locales={["fr-FR"]} />,
};

/** In a menu of actions, such as a row's. */
export const MenuRow: Story = {
  render: ({ full }) => (
    <div className="flex w-80 items-center gap-2 text-sm">
      <PersonMenuRow person={peopleFixture[3]!} locales={["de-DE"]} full={full} />
    </div>
  ),
};
