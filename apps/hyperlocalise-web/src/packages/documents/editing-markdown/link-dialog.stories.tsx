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
import { useIntl } from "react-intl";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";

import { promptMarkdownEditorLink } from "./link-dialog";

function AddLink({ url }: { url?: string }) {
  const intl = useIntl();
  return <Button onClick={() => void promptMarkdownEditorLink(intl, url)}>Add link</Button>;
}

const meta = {
  title: "Packages/Documents/Editing markdown/Link dialog",
  component: AddLink,
} satisfies Meta<typeof AddLink>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The address is selected, so typing or pasting replaces it. Enter saves. */
export const LongAddress: Story = {
  args: {
    url: "https://help.example.com/hc/en-us/articles/360041234567-Refunds-for-orders-that-were-split-into-several-parcels",
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add link" }));
    const field = await screen.findByRole("textbox", { name: "Link address" });
    await waitFor(() => expect(field).toHaveFocus());
  },
};
