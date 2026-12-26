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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, within } from "storybook/test";

import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";
import { UserPreferencesProvider } from "@/components/user-preferences/user-preferences-provider";
import { buildDefaultUserPreferences } from "@/lib/user-preferences/user-preferences";

import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  APP_SHELL_STORY_PROJECT_ID,
  AppShellStoryFrame,
} from "../app-shell.stories.fixture";

/** Someone who joined long ago and has not opened the list. */
const account = {
  id: "user_storybook",
  email: "dana.lee@example.com",
  firstName: "Dana",
  lastName: "Lee",
  createdAt: "2026-01-12T08:00:00Z",
  notificationPreferences: { emailEnabled: true, emailFormat: "digest" },
  preferences: buildDefaultUserPreferences("en"),
};

const projectPath = `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}`;

/** Opens What's new from Help in the bottom bar. The dots depend on today's date, so no story checks them. */
async function openWhatsNew(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByRole("button", { name: /^Help/ }));
  await userEvent.click(await screen.findByRole("menuitem", { name: /^What's new/ }));
  return within(await screen.findByRole("dialog", { name: "What's new" }));
}

const meta = {
  title: "App Shell/What's new",
  component: AppShellStoryFrame,
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: [
        http.get("*/v1/me", () => HttpResponse.json(account)),
        http.patch("*/v1/me/preferences", () => HttpResponse.json(account)),
        ...autumnMswHandlers(),
      ],
    },
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard` },
    },
  },
  decorators: [
    (Story) => (
      <UserPreferencesProvider>
        <Story />
      </UserPreferencesProvider>
    ),
  ],
} satisfies Meta<typeof AppShellStoryFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What a translator or reviewer sees: only what changes their own work. */
export const Translator: Story = {
  play: async ({ canvas }) => {
    const list = await openWhatsNew(canvas);
    await expect(list.getByText("For translators and reviewers")).toBeInTheDocument();
    await expect(
      list.getByRole("link", { name: "Urgent jobs and files" }),
    ).toHaveAccessibleDescription("Open My Jobs");
    await expect(list.queryByText("Deliver only after reviews")).not.toBeInTheDocument();
  },
};

/** A localization manager in a project. Sync has a New mark in the menu until they open it. */
export const LocalizationManager: Story = {
  args: { canManageJobs: true, canWriteProjects: true },
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: `${projectPath}/files` } },
  },
  play: async ({ canvas }) => {
    const list = await openWhatsNew(canvas);
    await expect(list.getByText("For localization managers")).toBeInTheDocument();
    await expect(
      list.getByRole("link", { name: "Several repository syncs in one project" }),
    ).toHaveAttribute("href", `${projectPath}/sync`);
  },
};
