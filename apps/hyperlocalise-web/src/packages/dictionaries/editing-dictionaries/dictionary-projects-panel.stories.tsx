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
import { type ComponentProps, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { useDoneMark } from "@/components/ui/done-mark";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { DictionaryProjectsPanel, type DictionaryPanelProject } from "./dictionary-projects-panel";

const failed = { retrying: false, onRetry: fn() };

const projectKey = (project: DictionaryPanelProject) => project.id;

type PanelProps = ComponentProps<typeof DictionaryProjectsPanel>;

/** Removes and restores in memory, as the page does with the server. */
function ProjectsPanel({
  projects: initialProjects,
  ...props
}: Omit<PanelProps, "removed" | "done" | "onRemove" | "onRestore"> & {
  projects: DictionaryPanelProject[];
}) {
  const [projects, setProjects] = useState(initialProjects);
  const removed = useRemovedRow(projects, projectKey);
  const done = useDoneMark();
  return (
    <DictionaryProjectsPanel
      {...props}
      removed={removed}
      done={done}
      onRemove={(project) => {
        removed.remove(project, "Removed", { canUndo: true });
        setProjects((current) => current.filter(({ id }) => id !== project.id));
      }}
      onRestore={(project) => {
        setProjects(initialProjects);
        removed.clear();
        done.show("Restored", project.id);
      }}
    />
  );
}

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Projects panel",
  component: ProjectsPanel,
  decorators: [
    (Story) => (
      <div className="max-w-80 p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    links: {
      project: ({ projectId, ...link }) => <a href={`/org/acme/projects/${projectId}`} {...link} />,
      allProjects: (link) => <a href="/org/acme/projects" {...link} />,
    },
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
    restoring: false,
    onAssign: fn(),
  },
} satisfies Meta<typeof ProjectsPanel>;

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
    failure: (
      <FailureNotice
        title="Couldn't attach that project"
        reason="Help center already uses 20 dictionaries."
        onDismiss={fn()}
      />
    ),
  },
};

/** The project keeps its place, says what changes, and can come back. */
export const Removed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const remove = () =>
      userEvent.click(canvas.getByRole("button", { name: "Remove from Product website" }));
    await remove();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Undo removing from Product website" }),
    );
    await expect(await canvas.findByText("Restored")).toBeInTheDocument();
    await remove();
    await expect(
      await canvas.findByText("Spellcheck flags its 18 words here again."),
    ).toBeInTheDocument();
    await expect(screen.queryByRole("alertdialog")).toBeNull();
  },
};
