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
import { useState, type ComponentProps } from "react";
import {
  BriefcaseIcon,
  CodeIcon,
  ShieldStarIcon,
  TranslateIcon,
  UserCheckIcon,
} from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { TaskAudienceList } from "./task-audience-list";

/** Keeps the people and teams, as the dialogs do. */
function TaskAudienceListDemo(props: ComponentProps<typeof TaskAudienceList>) {
  const [value, setValue] = useState(props.value);
  return <TaskAudienceList {...props} value={value} onValueChange={setValue} />;
}

const meta = {
  title: "Packages/Jobs/Completing jobs/Task audience list",
  component: TaskAudienceList,
  tags: ["autodocs"],
  args: {
    value: [
      { key: "ana", kind: "user", id: "user_ana", roles: [] },
      { key: "french", kind: "team", id: "team_fr", roles: ["reviewer"] },
    ],
    choices: {
      people: [{ id: "user_ana", name: "Ana Ruiz", email: "ana@example.com", userId: "user_ana" }],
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
    max: 50,
    onValueChange: fn(),
  },
  render: (args) => <TaskAudienceListDemo {...args} />,
} satisfies Meta<typeof TaskAudienceList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Add person or team/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German team/ }));
    await userEvent.keyboard("{Escape}");
    await expect(
      await canvas.findByRole("button", { name: /Roles for German team/ }),
    ).toBeVisible();
  },
};
