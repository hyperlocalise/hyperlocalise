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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { DictionaryProjectsPanel } from "./dictionary-projects-panel";

const failed = { retrying: false, onRetry: fn() };

const meta = {
  title: "App/Dictionaries/Projects panel",
  component: DictionaryProjectsPanel,
  decorators: [
    (Story) => (
      <div className="max-w-80 p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    organizationSlug: "acme",
    dictionaryName: "Product vocabulary",
    wordCount: 18,
    projects: [
      { id: "project-1", name: "Product website" },
      { id: "project-2", name: "Web app" },
    ],
    assignable: [{ id: "project-3", name: "Help center", localeCount: 3 }],
    workspaceHasProjects: true,
    loading: false,
    loadError: null,
    assignableLoading: false,
    assignableLoadError: null,
    canManage: true,
    assigning: false,
    removing: false,
    onAssign: fn(),
    onRemove: async () => {},
  },
} satisfies Meta<typeof DictionaryProjectsPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Assigned: Story = {};

/** Nothing can be assigned until it is known which projects use the dictionary. */
export const LoadFailed: Story = {
  args: { projects: [], loadError: failed },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText("Not used in any project yet.")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Assign project" })).toBeNull();
  },
};

/** The dictionary's own projects stay when only the workspace's projects failed. */
export const AssignableLoadFailed: Story = {
  args: { assignable: [], assignableLoadError: failed },
};

export const WorkspaceWithoutProjects: Story = {
  args: { projects: [], assignable: [], workspaceHasProjects: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Assign project" }));
    await waitFor(() => expect(screen.getByText("No projects yet")).toBeVisible());
  },
};

export const NotAssigned: Story = {
  args: {
    assignFailure: (
      <FailureNotice
        title="Couldn't attach that project"
        reason="Help center already uses 20 dictionaries."
        onDismiss={fn()}
      />
    ),
  },
};

/** The question stays open with the reason, so people can try again. */
export const NotRemoved: Story = {
  args: {
    onRemove: async () => {
      throw new Error("Only a manager of Web app can change its dictionaries.");
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /^Remove.*Web app|Web app.*remove/i }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getAllByRole("button").at(-1)!);
    await waitFor(() => expect(dialog.getByText(/Only a manager of Web app/)).toBeVisible());
  },
};
