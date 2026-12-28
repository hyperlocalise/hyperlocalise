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

import type { MemorySettings } from "./memory-settings";
import { MemorySettingsForm } from "./memory-settings-form";

const settings: MemorySettings = {
  suggestionMinScore: 75,
  draftPenalty: 5,
  autoAddFromProjects: true,
  provenanceVisibility: "workspace",
  localeFallbacks: [
    { locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true },
    { locales: ["de-AT", "de-CH"], fallbackLocale: "de-DE", enabled: true },
  ],
};

const meta = {
  title: "Packages/Memories/Setting suggestions/Form",
  component: MemorySettingsForm,
  args: {
    settings,
    locales: ["en-US", "fr-FR", "fr-CA", "de-DE", "de-AT", "de-CH"],
    onSave: fn(async (changes) => ({ ...settings, ...changes })),
    onDirtyChange: fn(),
  },
} satisfies Meta<typeof MemorySettingsForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole("button", { name: "Save settings" });
    await expect(save).toBeDisabled();
    const penalty = canvas.getByLabelText("Penalty for drafts");
    await userEvent.clear(penalty);
    await userEvent.type(penalty, "30");
    await expect(canvas.getByText(/Drafts score 70% at most/)).toBeVisible();
    await expect(args.onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledWith({ draftPenalty: 30 });
    await waitFor(() => expect(args.onDirtyChange).toHaveBeenLastCalledWith(false));
  },
};

export const NoRules: Story = { args: { settings: { ...settings, localeFallbacks: [] } } };

export const HidePeopleAndProjects: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("radio", { name: "Everyone except vendors" })).toBeChecked();
    await userEvent.click(
      canvas.getByRole("radio", { name: "Only admins and localization managers" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await expect(args.onSave).toHaveBeenCalledWith({ provenanceVisibility: "managers" });
  },
};

export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("You can no longer edit this memory.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: /Add translations from projects/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await expect(await canvas.findByText("You can no longer edit this memory.")).toBeVisible();
  },
};
