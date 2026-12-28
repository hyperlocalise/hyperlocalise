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
    const penalty = canvas.getByLabelText("Penalty for drafts");
    await userEvent.clear(penalty);
    await userEvent.type(penalty, "30");
    await expect(canvas.getByText(/Drafts score 70% at most/)).toBeVisible();
    await expect(args.onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(args.onDirtyChange).toHaveBeenLastCalledWith(false));
    await expect(args.onSave).toHaveBeenCalledWith({ draftPenalty: 30 });
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
  },
};

export const NoRules: Story = { args: { settings: { ...settings, localeFallbacks: [] } } };

/** A new rule says what is missing, and is saved once it has both sides. */
export const NewRule: Story = {
  args: { settings: { ...settings, localeFallbacks: [] } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add fallback rule" }));
    await expect(canvas.getByText(/Choose at least one language/)).toBeVisible();
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.type(
      canvas.getByRole("combobox", { name: "When there is no match in" }),
      "fr-CA",
    );
    await userEvent.click(await screen.findByRole("option", { name: /Canada/ }));
    await userEvent.keyboard("{Escape}");
    await expect(args.onSave).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("combobox", { name: "Use matches from" }));
    await userEvent.click(await screen.findByRole("option", { name: /French.*France/ }));
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith({
      localeFallbacks: [{ locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true }],
    });
  },
};

/** A removed rule can come back. */
export const RemovedRule: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Remove rule" })[0]!);
    await waitFor(() =>
      expect(args.onSave).toHaveBeenLastCalledWith({
        localeFallbacks: [settings.localeFallbacks[1]],
      }),
    );
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(canvas.getByText("Restored")).toBeVisible());
    await expect(args.onSave).toHaveBeenLastCalledWith({
      localeFallbacks: settings.localeFallbacks,
    });
  },
};

export const HidePeopleAndProjects: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("radio", { name: "Everyone except vendors" })).toBeChecked();
    await userEvent.click(
      canvas.getByRole("radio", { name: "Only admins and localization managers" }),
    );
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith({ provenanceVisibility: "managers" });
  },
};

/** The switches show what is saved again, and Try again keeps the choice. */
export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("You can no longer edit this memory.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const autoAdd = canvas.getByRole("switch", { name: /Add translations from projects/ });
    await userEvent.click(autoAdd);
    await expect(await canvas.findByText("You can no longer edit this memory.")).toBeVisible();
    await expect(autoAdd).toBeChecked();
    const firstRule = canvas.getAllByRole("switch", { name: "On" })[0]!;
    await userEvent.click(firstRule);
    await waitFor(() =>
      expect(canvas.getAllByText("You can no longer edit this memory.")).toHaveLength(2),
    );
    await expect(firstRule).toBeChecked();
  },
};
