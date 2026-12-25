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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { LocalesSettings } from "./locales-settings";

const meta = {
  title: "Packages/Projects/Editing project settings/Languages",
  component: LocalesSettings,
  args: {
    values: {
      name: "Mobile app",
      identifier: "MOB",
      description: "Screens, push messages and store texts of the app.",
      translationContext: "Friendly and short. Say **you**, never *the user*.",
      sourceLocale: "en-US",
      targetLocales: ["de-DE", "ja-JP", "ar"],
    },
    errors: {},
    isSaving: false,
    isDirty: true,
    done: null,
    failure: null,
    onChange: fn(),
    onSubmit: fn((event) => event.preventDefault()),
    project: {
      sourceLocale: "en-US",
      targetLocales: ["de-DE", "ja-JP", "ar"],
      sourceLocaleLocked: true,
    },
    localesEditable: true,
    removedLocales: [],
    onCancelRemoval: fn(),
    onConfirmRemoval: fn(),
  },
} satisfies Meta<typeof LocalesSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A project of a connected TMS keeps its languages there. */
export const FromConnectedTms: Story = { args: { localesEditable: false } };

export const AsksBeforeRemoving: Story = {
  args: { removedLocales: ["ja-JP"] },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: /^Remove/ }));
    await expect(args.onConfirmRemoval).toHaveBeenCalled();
  },
};
