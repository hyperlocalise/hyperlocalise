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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import { promptMarkdownEditorImageSource } from "./image-source-dialog";

function InsertImage({ allowUpload }: { allowUpload: boolean }) {
  const intl = useIntl();
  return (
    <Button
      variant="outline"
      onClick={() => void promptMarkdownEditorImageSource(intl, { allowUpload })}
    >
      Insert an image
    </Button>
  );
}

const meta = {
  title: "Packages/Documents/Editing markdown/Image Source Dialog",
  component: InsertImage,
  args: { allowUpload: true },
} satisfies Meta<typeof InsertImage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A wrong link says so once people insert it. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Insert an image" }));
    const dialog = await screen.findByRole("dialog", { name: "Insert image" });
    await userEvent.type(within(dialog).getByRole("textbox"), "chart.png");
    await userEvent.click(within(dialog).getByRole("button", { name: "Insert" }));
    await waitFor(() =>
      expect(within(dialog).getByText(/^Enter a link to an image/)).toBeVisible(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};

/** Where images can't be uploaded, only a link is asked for. */
export const LinkOnly: Story = {
  args: { allowUpload: false },
};
