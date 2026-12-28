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
import { useState, type ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { PlugIcon } from "@phosphor-icons/react";

import type { TableSort } from "@/components/ui/table-column-layout";
import { useTableLayout } from "@/components/ui/use-table-layout";

import {
  createProjectListRow,
  nativeProjectsFixture,
  projectLinksFixture,
  tmsProjectsFixture,
} from "./projects.fixture";
import { ProjectsTable, ProjectsTableFrame, useProjectsTableColumns } from "./projects-table";

const loaded = { isLoading: false, isError: false, isSuccess: true, error: null };

function ProjectsList({ children }: { children: ReactNode }) {
  const [sort, setSort] = useState<TableSort | null>(null);
  return (
    <ProjectsTableFrame
      label="Projects"
      columns={useProjectsTableColumns({ hasSources: true })}
      table={useTableLayout("projects")}
      sort={sort}
      onSortChange={setSort}
    >
      {children}
    </ProjectsTableFrame>
  );
}

const meta = {
  title: "Packages/Projects/Tracking projects/Table",
  component: ProjectsTable,
  args: {
    projects: nativeProjectsFixture,
    projectsQuery: loaded,
    isSavingProject: false,
    isDeletingProject: false,
    links: projectLinksFixture,
    provider: { name: () => "Crowdin", renderMark: () => <PlugIcon className="size-4" /> },
    variant: "native",
    onEditProject: fn(),
    onDeleteProject: fn(),
  },
  render: (args) => (
    <ProjectsList>
      <ProjectsTable {...args} />
    </ProjectsList>
  ),
} satisfies Meta<typeof ProjectsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Pinned projects have a heading of their own. Projects of every source share a list. */
export const Pinned: Story = {
  render: (args) => (
    <ProjectsList>
      <ProjectsTable {...args} groupLabel="Pinned" />
      <ProjectsTable {...args} groupLabel="Other projects" projects={tmsProjectsFixture} />
    </ProjectsList>
  ),
};

export const LongNames: Story = {
  args: {
    projects: [
      createProjectListRow({
        name: "Seasonal campaign landing pages, emails and in-app messages for DACH, Nordics and Benelux",
        descriptionValue: "Address the reader formally. ".repeat(8),
        openJobCount: 12_480,
        isActive: false,
      }),
    ],
  },
};

export const Loading: Story = {
  args: { projects: [], projectsQuery: { ...loaded, isLoading: true, isSuccess: false } },
};

export const NotLoaded: Story = {
  args: {
    projects: [],
    projectsQuery: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("The server didn't answer. Try again in a minute."),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("The server didn't answer.");
  },
};
