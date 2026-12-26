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
import { useState } from "react";
import { PlugIcon } from "@phosphor-icons/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import {
  customFieldsFixture,
  customFieldValuesFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";
import { fieldsUsedOn } from "@/packages/custom-fields/defining-fields/custom-field";
import { useFieldTableFixture } from "@/packages/custom-fields/listing-by-fields/field-table.fixture";

import {
  createProjectListRow,
  nativeProjectsFixture,
  projectLinksFixture,
  tmsProjectsFixture,
} from "./projects.fixture";
import { ProjectsPageStore } from "./projects-page-store";
import { ProjectsPageView } from "./projects-page-view";

const loaded = { isLoading: false, isError: false, isSuccess: true, error: null };
const noTms = {
  isKnown: true,
  isConnected: false,
  projects: [],
  query: { ...loaded, isSuccess: false },
  isFetching: false,
};

const meta = {
  title: "Packages/Projects/Tracking projects/Page",
  component: ProjectsPageView,
  parameters: { layout: "fullscreen" },
  render: function PageStory(args) {
    const [store] = useState(() => new ProjectsPageStore("projects-page-story"));
    return <ProjectsPageView {...args} store={store} />;
  },
  args: {
    store: new ProjectsPageStore("projects-page-story"),
    links: projectLinksFixture,
    provider: { name: () => "Crowdin", renderMark: () => <PlugIcon className="size-4" /> },
    nativeProjects: nativeProjectsFixture,
    nativeQuery: loaded,
    tms: {
      isKnown: true,
      isConnected: true,
      name: "Crowdin",
      projects: tmsProjectsFixture,
      query: loaded,
      isFetching: false,
    },
    templates: [],
    canEditProjects: true,
    canManageTemplates: true,
    onCreate: fn(async () => ({ id: "new" })),
    onEdit: fn(async () => undefined),
    onDelete: fn(async () => undefined),
    onSaveAsTemplate: fn(async () => undefined),
    onReload: fn(async () => nativeProjectsFixture),
  },
} satisfies Meta<typeof ProjectsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { phone: { firstRow: "tbody tr" } },
};

/** Only our own projects, with a way to connect a TMS. */
export const WithoutTms: Story = { args: { tms: noTms } };

export const FirstVisit: Story = {
  args: { tms: noTms, nativeProjects: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Create your first localization project" }),
    ).toBeInTheDocument();
  },
};

/** Our own projects are in, and the TMS did not answer: totals that need both say so. */
export const TmsNotLoaded: Story = {
  args: {
    tms: {
      isKnown: true,
      isConnected: true,
      name: "Crowdin",
      projects: [],
      query: {
        isLoading: false,
        isError: true,
        isSuccess: false,
        error: new Error("Crowdin did not answer."),
        onRetry: fn(),
      },
      isFetching: false,
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getAllByText("Couldn't load")).toHaveLength(3);
    await userEvent.click(
      canvas.getAllByRole("button", { name: "Try again", description: "Couldn't load" })[0]!,
    );
    await expect(args.tms.query.onRetry).toHaveBeenCalledOnce();
  },
};

/** The totals keep their place while the lists load. */
export const Loading: Story = {
  args: {
    nativeProjects: [],
    nativeQuery: { isLoading: true, isError: false, isSuccess: false, error: null },
    tms: { ...noTms, isKnown: false },
  },
};

/** The dialog stays open and says why. */
export const NotCreated: Story = {
  args: {
    onCreate: fn(() => Promise.reject(new Error("Another project already has this name."))),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "Product Docs");
    await userEvent.click(dialog.getByRole("button", { name: "Create project" }));
    const notice = await dialog.findByRole("alert");
    await expect(notice).toHaveTextContent("Couldn't create the project");
    await expect(notice).toHaveTextContent("Another project already has this name.");
  },
};

/** The new row says so, and is tinted. */
export const Created: Story = {
  render: function CreatedStory(args) {
    const [store] = useState(() => new ProjectsPageStore("projects-page-story"));
    const [projects, setProjects] = useState(args.nativeProjects);
    return (
      <ProjectsPageView
        {...args}
        store={store}
        nativeProjects={projects}
        onReload={async () => {
          const next = [createProjectListRow({ id: "new", name: "Help Center" }), ...projects];
          setProjects(next);
          return next;
        }}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "Help Center");
    await userEvent.click(dialog.getByRole("button", { name: "Create project" }));
    const mark = await canvas.findByText("Created");
    await waitFor(() => expect(mark).toBeVisible());
    await expect(mark.closest("tr")).toHaveTextContent("Help Center");
  },
};

/** The workspace's own fields are columns of a table. Projects of a TMS have none. */
export const Fields: Story = {
  render: function FieldsStory(args) {
    const [store] = useState(() => new ProjectsPageStore("projects-page-story"));
    const table = useFieldTableFixture(
      args.nativeProjects.map((project, index) => ({
        id: project.id,
        name: project.name,
        values: index === 0 ? customFieldValuesFixture : {},
        editable: true,
        project,
      })),
      { fields: fieldsUsedOn(customFieldsFixture, "project") },
    );
    return (
      <ProjectsPageView
        {...args}
        store={store}
        nativeProjects={table.rows.map((row) => ({
          ...row.project,
          customFieldValues: row.values,
        }))}
        fields={{ ...table.data, isUseful: true, notice: null, dialogs: null }}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Table" }));
    await expect(await canvas.findByRole("columnheader", { name: "Client" })).toBeVisible();
  },
};
