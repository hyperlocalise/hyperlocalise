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

import { askAdminFixture, planLimitFixture } from "@/components/ui/plan-limit.fixture";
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
import type { ProjectListRow } from "./project-list";
import { ProjectsPageStore } from "./projects-page-store";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";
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
    now: Date.now(),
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
    onPin: fn(async (_project: ProjectListRow, _isPinned: boolean) => undefined),
    onReload: fn(async () => nativeProjectsFixture),
  },
} satisfies Meta<typeof ProjectsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { phone: { firstRow: "tbody tr" } },
};

/** Projects of both sources are one list, which sorts as one. */
export const SortedAcrossSources: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.queryByRole("rowheader", { name: /^Crowdin/ })).toBeNull();
    const names = () =>
      [...canvasElement.querySelectorAll("tbody th[scope=row]")].map(
        (cell) => cell.querySelector("a")?.textContent,
      );
    await userEvent.click(canvas.getByRole("button", { name: "Project" }));
    const other = [...nativeProjectsFixture, ...tmsProjectsFixture].filter((row) => !row.isPinned);
    const sorted = other
      .map(({ name }) => name)
      .toSorted((left, right) => left.localeCompare(right, "en", { numeric: true }));
    await expect(names().slice(-other.length)).toEqual(sorted);
  },
};

/** Only our own projects: without a connected TMS the page doesn't speak of one. */
export const WithoutTms: Story = {
  args: { tms: noTms },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/TMS|provider/)).not.toBeInTheDocument();
  },
};

const noProjectsLeft = { kind: "projects", used: 5, limit: 5 } as const;

/** Once no project is left on the plan, the way out takes the place of New project. */
export const NoProjectsLeft: Story = {
  args: { projectLimit: planLimitFixture(noProjectsLeft) },
  parameters: { phone: { firstRow: "tbody tr" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/No projects left on Starter/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "New project" })).not.toBeInTheDocument();
  },
};

/** The same for people who can't change the plan. */
export const NoProjectsLeftAskAnAdmin: Story = {
  args: { projectLimit: planLimitFixture(noProjectsLeft, askAdminFixture()) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Ask an admin" })).toBeVisible();
  },
};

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
    await expect(canvas.getAllByText("Couldn't load").length).toBeGreaterThan(2);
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
    await userEvent.click(canvas.getByRole("button", { name: "Display options" }));
    await userEvent.click(await within(document.body).findByRole("radio", { name: "Table" }));
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByRole("columnheader", { name: "Client" })).toBeVisible();
  },
};

/**
 * Pinned projects of every source come first, by name. A project moves as soon as someone presses
 * its pin, which keeps the focus.
 */
export const Pinned: Story = {
  render: function PinnedStory(args) {
    const [store] = useState(() => new ProjectsPageStore("projects-page-pinned-story"));
    const [pinnedIds, setPinnedIds] = useState(["mobile"]);
    const withPins = (projects: readonly ProjectListRow[]) =>
      projects.map((project) => ({ ...project, isPinned: pinnedIds.includes(project.id) }));
    return (
      <ProjectsPageView
        {...args}
        store={store}
        nativeProjects={withPins(args.nativeProjects)}
        tms={{ ...args.tms, projects: withPins(args.tms.projects) }}
        onPin={async (project, isPinned) => {
          await args.onPin(project, isPinned);
          setPinnedIds((ids) =>
            isPinned ? [...ids, project.id] : ids.filter((id) => id !== project.id),
          );
        }}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    const names = () =>
      canvas
        .getAllByRole("rowheader")
        .flatMap((cell) => within(cell).queryAllByRole("link"))
        .map((link) => link.textContent);
    await expect(names()).toEqual(["Mobile App", "Marketing Site", "Product Docs"]);

    canvas.getByRole("button", { name: "Pin Marketing Site" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvas.getByText("2 projects")).toBeInTheDocument());
    await expect(names()).toEqual(["Marketing Site", "Mobile App", "Product Docs"]);
    const pin = canvas.getByRole("button", { name: "Pin Marketing Site" });
    await expect(pin).toHaveFocus();
    await expect(pin).toHaveAttribute("aria-pressed", "true");
  },
};

/** The project stays where it was, and the page says why. */
export const NotPinned: Story = {
  args: { onPin: fn(() => Promise.reject(new Error("Projects are unavailable"))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Pin Product Docs" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't pin the project");
    await expect(canvas.queryByText("Pinned")).not.toBeInTheDocument();
  },
};

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: function LoadingPageStory(args) {
    const [store] = useState(() => new ProjectsPageStore("projects-page-loading-story"));
    return (
      <LoadsInPlace>
        {(isLoading) => (
          <ProjectsPageView {...args} {...(isLoading ? Loading.args : null)} store={store} />
        )}
      </LoadsInPlace>
    );
  },
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "[data-slot=view-toolbar]", "thead", "tbody tr:nth-child(2)"],
      loadedText: "Crowdin",
    });
  },
};
