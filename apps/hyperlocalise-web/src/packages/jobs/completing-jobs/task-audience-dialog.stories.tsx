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
import {
  BriefcaseIcon,
  CodeIcon,
  ShieldStarIcon,
  TranslateIcon,
  UserCheckIcon,
} from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { TaskAudienceDialog } from "./task-audience-dialog";

const meta = {
  title: "Packages/Jobs/Completing jobs/Who does this task",
  component: TaskAudienceDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    initial: { mode: "claim", audience: [] },
    choices: {
      people: [
        { id: "user_ana", name: "Ana Ruiz", email: "ana@example.com", userId: "user_ana" },
        { id: "user_ben", name: "Ben Okafor", email: "ben@example.com", userId: "user_ben" },
      ],
      teams: [
        { id: "team_fr", name: "French team" },
        { id: "team_de", name: "German team" },
      ],
    },
    roleIcons: {
      admin: ShieldStarIcon,
      localization_manager: BriefcaseIcon,
      developer: CodeIcon,
      reviewer: UserCheckIcon,
      translator: TranslateIcon,
    },
    pending: false,
    onSave: fn(),
  },
} satisfies Meta<typeof TaskAudienceDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One person does it, so there is nobody to choose here. */
export const OnePerson: Story = {
  args: { initial: { mode: "direct", audience: [] } },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      mode: "direct",
      strategy: undefined,
      assignees: [],
      claimWithinHours: null,
    });
  },
};

export const PickedAutomatically: Story = {
  args: {
    initial: {
      mode: "auto",
      strategy: "round_robin",
      claimWithinHours: 24,
      audience: [
        { kind: "user", id: "user_ana", roles: null },
        { kind: "team", id: "team_fr", roles: ["reviewer"] },
        { kind: "user", id: "user_gone", roles: null },
      ],
    },
  },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByText("Someone who left the workspace")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      mode: "auto",
      strategy: "round_robin",
      assignees: [
        { kind: "user", id: "user_ana", roles: [] },
        { kind: "team", id: "team_fr", roles: ["reviewer"] },
        { kind: "user", id: "user_gone", roles: [] },
      ],
      claimWithinHours: 24,
    });
  },
};

export const CouldNotSave: Story = {
  args: {
    initial: { mode: "claim", audience: [{ kind: "team", id: "team_de", roles: null }] },
    failure: <FailureNotice title="Couldn't change who does this task" />,
  },
};
