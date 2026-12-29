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
import { useState, type ComponentProps } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { qaProjectSettings } from "./qa-settings.fixture";
import { QaSettingsDialog } from "./qa-settings-dialog";
import { QaSettingsStore, type QaSettingsTab } from "./qa-settings-store";

function OpenDialog({
  tab = "checks",
  ...props
}: Omit<ComponentProps<typeof QaSettingsDialog>, "store"> & { tab?: QaSettingsTab }) {
  const [store] = useState(() => {
    const opened = new QaSettingsStore();
    opened.open();
    opened.setTab(tab);
    return opened;
  });
  return <QaSettingsDialog {...props} store={store} />;
}

const meta = {
  title: "Packages/QA/Setting checks/QA Settings Dialog",
  component: OpenDialog,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
  args: {
    settings: qaProjectSettings,
    findingsByCheck: { spelling: 12, glossary_violation: 3 },
    hasGuidelineCheck: true,
    isSaving: false,
    isError: false,
    onSave: fn(),
  },
} satisfies Meta<typeof OpenDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** How strict each check is. The numbers are what the latest scan found. */
export const Checks: Story = {};

/** The check for what an AI model left in by mistake is on as a warning until someone changes it. */
export const StrayText: Story = {
  play: async () => {
    const help = await screen.findByText(/Letters from another writing system/);
    help.scrollIntoView({ block: "center" });
    await waitFor(() => expect(help).toBeVisible());
  },
};

/** The check for spaces around tags is on as a warning until someone changes it. */
export const SpacesAroundTags: Story = {
  play: async () => {
    const help = await screen.findByText(/A space beside a tag/);
    help.scrollIntoView({ block: "center" });
    await waitFor(() => expect(help).toBeVisible());
  },
};

/** AI reads the spelling of Chinese and Japanese only when someone turns it on. */
export const AiSpelling: Story = {
  play: async () => {
    const choice = await screen.findByRole("checkbox", { name: "Check with AI" });
    await expect(choice).not.toBeChecked();
    await userEvent.click(choice);
    await expect(choice).toBeChecked();
    await expect(screen.getByText("1 unsaved change")).toBeVisible();
  },
};

/** The points each error costs, and the score a translation needs. */
export const QualityScore: Story = { args: { tab: "score" } };

/** Someone who can't change the settings can read them. */
export const ReadOnly: Story = {
  args: { settings: { ...qaProjectSettings, canManageSchedule: false } },
};

/** The dialog stays open with the changes, so people can try again. */
export const NotSaved: Story = { args: { isError: true } };
