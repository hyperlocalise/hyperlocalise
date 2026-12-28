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

import { Rows } from "@/components/ui/layout/rows";

import { ReleasePerson } from "./release-person";

const meta = {
  title: "Packages/Releases/Comparing releases/Person",
  component: ReleasePerson,
  args: { person: null },
  render: () => (
    <Rows spacing="1u">
      <ReleasePerson person={{ id: "user_1", name: "Aleksandra Wiśniewska-Kowalczyk" }} />
      <ReleasePerson person={{ id: "user_2", name: null }} />
      <ReleasePerson person={null} />
    </Rows>
  ),
} satisfies Meta<typeof ReleasePerson>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A member with a name, one without, and one whose account is gone. */
export const Default: Story = {};
