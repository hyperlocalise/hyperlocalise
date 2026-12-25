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
import { expect, fn, screen, waitFor } from "storybook/test";

import { ProposeTermPopover } from "./propose-term-popover";

const meta = {
  title: "Packages/Glossaries/Reviewing proposals/Propose a term",
  component: ProposeTermPopover,
  parameters: { layout: "centered" },
  args: {
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
    onPropose: fn(async () => {}),
  },
} satisfies Meta<typeof ProposeTermPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Propose term" }));
    await userEvent.type(await screen.findByLabelText(/^Source term/), "Agency");
    await userEvent.type(screen.getByLabelText("Translation"), "Agence");
    await userEvent.click(screen.getByRole("button", { name: "Send for review" }));
    await waitFor(() =>
      expect(args.onPropose).toHaveBeenCalledWith({
        sourceTerm: "Agency",
        translation: "Agence",
        locale: "fr-FR",
      }),
    );
    await waitFor(() => expect(canvas.getByRole("button", { name: /Sent/ })).toBeVisible());
  },
};
