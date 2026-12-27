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
import { expect, within, waitFor } from "storybook/test";

import { automationsFixture, createVisualWorkflowSummary } from "./automations.fixture";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";
import { AutomationsPageView } from "./automations-page-view";
import { AutomationsSavedViews } from "./automations-saved-views";

const fixedNow = Date.UTC(2026, 5, 7, 12, 0, 0);

const meta = {
  title: "App/Automations/Page",
  component: AutomationsPageView,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/automations",
        query: {},
      },
    },
  },
  args: {
    organizationSlug: "acme",
    automations: automationsFixture,
    visualWorkflows: [createVisualWorkflowSummary()],
    workflowsAvailable: true,
    projectNames: new Map([["project-1", "Marketing Site"]]),
    isLoading: false,
    now: fixedNow,
    autoReview: {
      enabled: true,
      additionalPrompt: "Focus on ICU message syntax.",
      githubInstallationRepositoryIds: ["repo-1"],
      repositories: [
        {
          id: "repo-1",
          fullName: "acme/app",
          enabled: true,
          archived: false,
        },
      ],
    },
    onSaveAutoReview: async () => {},
  },
} satisfies Meta<typeof AutomationsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(
      await canvas.findByRole("heading", { name: "GitHub Auto-review" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("On · 1 repository")).toBeInTheDocument();
    await expect(await canvas.findByText("Validate localisation on push")).toBeInTheDocument();
    await expect(await canvas.findByText("Release localisation check")).toBeInTheDocument();
    await expect(await canvas.findByText("Manual → 2 steps")).toBeInTheDocument();
    await waitFor(async () => expect(await canvas.findAllByText("Marketing Site")).toHaveLength(4));
    await expect(
      within(canvas.getByRole("link", { name: /Release localisation check/ })).getByText(
        "Workspace",
      ),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: /New automation/ })).toHaveAttribute(
      "href",
      "/org/acme/automations/create",
    );

    await userEvent.click(await canvas.findByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("button", { name: "Save" })).toBeInTheDocument();
    await expect(await body.findByText("acme/app")).toBeInTheDocument();
    await expect(await body.findByLabelText("Enable Auto-review")).toBeInTheDocument();
  },
};

/** The Save button says that the settings are saved. */
export const AutoReviewSaved: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("switch", { name: "Enable Auto-review" }));
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(body.getByText("Saved")).toBeVisible());
  },
};

export const Loading: Story = {
  args: {
    automations: [],
    isLoading: true,
  },
  play: async ({ canvas }) => {
    const loadingRegion = canvas.getByLabelText("Loading automations");
    await expect(loadingRegion.children).toHaveLength(3);
  },
};

export const Empty: Story = {
  args: {
    automations: [],
    visualWorkflows: [],
    isLoading: false,
    assistant: { aiFeaturesStatus: "allowed", pending: false, onSubmitPrompt: () => {} },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Put your localisation work on autopilot" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("textbox", { name: "Describe the automation" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Browse templates" })).toHaveAttribute(
      "href",
      "/org/acme/automations/create",
    );
  },
};

export const LoadError: Story = {
  args: {
    automations: [],
    error: new Error("The automations API returned a 500."),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load automations.")).toBeInTheDocument();
  },
};

export const FilterByStatus: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Paused 1" }));
    await expect(await canvas.findByText("Manual release checklist")).toBeInTheDocument();
    await expect(canvas.queryByText("Weekly translation sync")).not.toBeInTheDocument();
  },
};

export const FilterByProjectAndType: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Filter" }));
    await userEvent.click(await body.findByRole("menuitem", { name: /^Project/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Marketing Site" }));
    await expect(canvas.queryByText("Release localisation check")).not.toBeInTheDocument();

    // The value can be changed in the row of active filters.
    await userEvent.keyboard("{Escape}{Escape}");
    await userEvent.click(await canvas.findByRole("button", { name: /^Project.*Marketing Site/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Workspace" }));
    await expect(await canvas.findByText("Release localisation check")).toBeInTheDocument();
    await expect(canvas.queryByText("Validate localisation on push")).not.toBeInTheDocument();
  },
};

const savedView = {
  list: "automations",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views sit above the list. One with a filter that a list lacks doesn't show there. */
export const SavedViews: Story = {
  args: {
    workflowsAvailable: false,
    renderSavedViews: (list) => (
      <AutomationsSavedViews organizationSlug="acme" offersProject offersType={false} {...list} />
    ),
  },
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/saved-views", () =>
          HttpResponse.json({
            savedViews: [
              {
                ...savedView,
                id: "view_paused",
                name: "Paused in Marketing",
                icon: { type: "icon", name: "warning", color: "butter" },
                state: { status: "paused", projectId: "project-1" },
              },
              {
                ...savedView,
                id: "view_drafts",
                name: "My drafts",
                icon: null,
                state: { status: "draft" },
              },
              {
                ...savedView,
                id: "view_workflows",
                name: "Workflows",
                icon: null,
                state: { type: "workflow" },
              },
            ],
          }),
        ),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Paused in Marketing" }));
    await expect(
      await canvas.findByRole("button", { name: "Paused in Marketing", pressed: true }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Manual release checklist")).toBeInTheDocument();
    await expect(canvas.queryByText("Weekly translation sync")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Workflows" })).toBeNull();
  },
};

export const SearchByProjectName: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole("searchbox", { name: "Search automations" }),
      "marketing",
    );

    await expect(canvas.getByText("Validate localisation on push")).toBeInTheDocument();
    await expect(canvas.getByText("Weekly translation sync")).toBeInTheDocument();
    await expect(canvas.queryByText("Release localisation check")).not.toBeInTheDocument();
  },
};

export const ProjectNamesLoading: Story = {
  args: {
    projectNames: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Project")).toBeInTheDocument();
    await expect(canvas.queryByText("Marketing Site")).not.toBeInTheDocument();
    // An automation without a project needs no name, so it reads as the workspace's at once.
    await expect(
      within(canvas.getByRole("link", { name: /Release localisation check/ })).getByText(
        "Workspace",
      ),
    ).toBeInTheDocument();
  },
};

export const UnknownProject: Story = {
  args: {
    projectNames: new Map(),
  },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByLabelText("Unknown project")).toHaveLength(4),
    );
  },
};

export const ProjectScoped: Story = {
  args: {
    projectId: "project-1",
    automations: automationsFixture.filter((automation) => automation.projectId === "project-1"),
  },
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/projects/project-1/automations",
        query: {},
      },
    },
  },
  play: async ({ canvas }) => {
    // Every row is from this project, so the Project column would say nothing.
    await expect(await canvas.findByText("Last run")).toBeInTheDocument();
    await expect(canvas.queryByText("Project")).not.toBeInTheDocument();
    await expect(canvas.queryByText("GitHub Auto-review")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Release localisation check")).not.toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: /Validate localisation on push/i }),
    ).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1/automations/11111111-1111-4111-8111-111111111111",
    );
    await expect(await canvas.findByRole("link", { name: /New automation/i })).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1/automations/create",
    );
  },
};

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => <AutomationsPageView {...args} {...(isLoading ? Loading.args : null)} />}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "h2", "input", "a[href*=create]"],
      loadedText: "Release localisation check",
    });
  },
};
