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
import { expect, fn } from "storybook/test";

import { ProjectAvatar } from "@/packages/projects/tracking-projects/project-avatar";

import { GeneralSettings } from "./general-settings";

const meta = {
  title: "Packages/Projects/Editing project settings/General",
  component: GeneralSettings,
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
    metadataEditable: true,
    icon: <ProjectAvatar project={{ id: "project_1", name: "Mobile app", logoUrl: null }} />,
    iconFailure: null,
  },
} satisfies Meta<typeof GeneralSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const identifier = canvas.getByRole("textbox", { name: "Identifier" });
    await userEvent.type(identifier, "x");
    await expect(args.onChange).toHaveBeenLastCalledWith("identifier", "MOBX");
    await userEvent.click(canvas.getByRole("button", { name: "Save general settings" }));
    await expect(args.onSubmit).toHaveBeenCalled();
  },
};

/** A project of a connected TMS keeps its name there. Its identifier is ours. */
export const FromConnectedTms: Story = { args: { metadataEditable: false } };

export const Wrong: Story = {
  args: { errors: { identifier: "Use 1 to 10 letters and numbers, starting with a letter." } },
};
