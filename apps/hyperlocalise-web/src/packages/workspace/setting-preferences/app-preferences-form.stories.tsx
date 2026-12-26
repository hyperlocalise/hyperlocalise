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

import { AppPreferencesForm } from "./app-preferences-form";

const meta = {
  title: "Packages/Workspace/Setting preferences/App preferences",
  component: AppPreferencesForm,
  args: {
    preferences: {
      theme: "system",
      timezone: "Asia/Tokyo",
      hourCycle: "h23",
      weekStart: "auto",
      editorDensity: "compact",
      editorOneLine: true,
      editorTextSize: 100,
    },
    languageName: "日本語",
    isLoading: false,
    isSaving: false,
    renderLanguageDialog: () => null,
    onChange: fn(),
  },
} satisfies Meta<typeof AppPreferencesForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Theme" }));
    await userEvent.click(await screen.findByRole("option", { name: "Dark" }));
    await expect(args.onChange).toHaveBeenCalledWith({ theme: "dark" });
  },
};

/** Days in the person's language; Automatic names the day that language uses. */
export const FirstDayOfTheWeek: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const weekStart = canvas.getByRole("combobox", { name: "First day of the week" });
    await expect(weekStart).toHaveTextContent("Automatic (Sunday)");
    await userEvent.click(weekStart);
    await userEvent.click(await screen.findByRole("option", { name: "Monday" }));
    await expect(args.onChange).toHaveBeenCalledWith({ weekStart: "monday" });
  },
};

export const Saving: Story = { args: { isSaving: true } };

export const LoadFailed: Story = { args: { isError: true, onRetry: fn() } };
