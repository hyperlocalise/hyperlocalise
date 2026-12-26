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
import { expect, fn, screen } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";

import {
  DictionaryStatusBadge,
  DictionaryStatusBanner,
  DictionaryStatusMenu,
} from "./dictionary-status";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Status",
  component: DictionaryStatusMenu,
  subcomponents: { DictionaryStatusBadge, DictionaryStatusBanner },
  args: { status: "active", canChange: true, onChange: fn() },
} satisfies Meta<typeof DictionaryStatusMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** People who can edit the dictionary change its status here. */
export const Menu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Active/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Archived/ }));
    await expect(args.onChange).toHaveBeenCalledWith("archived");
  },
};

/** Everyone else reads it. */
export const ReadOnly: Story = { args: { canChange: false } };

/** In the list, where Draft and Archived explain themselves on hover. */
export const Badges: Story = {
  render: () => (
    <Row spacing="2u" width="auto">
      <DictionaryStatusBadge status="active" />
      <DictionaryStatusBadge status="draft" />
      <DictionaryStatusBadge status="archived" />
    </Row>
  ),
};

/** Above the words of a dictionary that spellcheck doesn't use. */
export const Banners: Story = {
  // Two pages under each other.
  parameters: { oneSolidButton: false },
  render: () => (
    <Rows spacing="2u">
      <DictionaryStatusBanner
        status="draft"
        projectNames={["Product website", "Help center"]}
        wordCount={128}
        canChange
        onActivate={fn()}
      />
      <DictionaryStatusBanner
        status="archived"
        projectNames={[]}
        wordCount={12}
        canChange
        onActivate={fn()}
      />
    </Rows>
  ),
};
