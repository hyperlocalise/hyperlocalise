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
import { expect, fn, waitFor } from "storybook/test";

import { useTextSetting } from "@/components/settings/use-text-setting";
import { ProjectAvatar } from "@/packages/projects/tracking-projects/project-avatar";

import { GeneralSettings } from "./general-settings";

function GeneralSettingsDemo({
  metadataEditable,
  onSave,
}: {
  metadataEditable: boolean;
  onSave: (value: string) => Promise<unknown>;
}) {
  const failed = "Couldn't save the project settings";
  return (
    <GeneralSettings
      metadataEditable={metadataEditable}
      icon={<ProjectAvatar project={{ id: "project_1", name: "Mobile app", logoUrl: null }} />}
      iconFailure={null}
      name={useTextSetting({ saved: "Mobile app", onSave, failed })}
      identifier={useTextSetting({
        saved: "MOB",
        format: (value) => value.toUpperCase(),
        clean: (value) => value.trim().toUpperCase(),
        check: (value) =>
          /^[A-Z][A-Z0-9]{0,9}$/.test(value)
            ? null
            : "Use 1 to 10 letters and numbers, starting with a letter.",
        onSave,
        failed,
      })}
      description={useTextSetting({
        saved: "Screens, push messages and store texts of the app.",
        onSave,
        failed,
      })}
    />
  );
}

const meta = {
  title: "Packages/Projects/Editing project settings/General",
  component: GeneralSettingsDemo,
  args: { metadataEditable: true, onSave: fn(async () => undefined) },
} satisfies Meta<typeof GeneralSettingsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Identifier" }), "x{Enter}");
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith("MOBX");
  },
};

/** A project of a connected TMS keeps its name there. Its identifier is ours. */
export const FromConnectedTms: Story = { args: { metadataEditable: false } };

export const Wrong: Story = {
  play: async ({ canvas, userEvent }) => {
    const identifier = canvas.getByRole("textbox", { name: "Identifier" });
    await userEvent.clear(identifier);
    await userEvent.type(identifier, "1app{Enter}");
    await expect(canvas.getByRole("alert")).toHaveTextContent("Use 1 to 10 letters");
  },
};
