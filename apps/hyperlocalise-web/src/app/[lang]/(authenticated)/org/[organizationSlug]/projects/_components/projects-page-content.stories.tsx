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
import { ALL_WORKSPACE_FEATURE_FLAGS } from "@/components/app-shell/app-shell.stories.fixture";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, screen, waitFor, within } from "storybook/test";
import { ProjectsPageContent } from "./projects-page-content";
import { recordRecentProjectVisit } from "@/packages/projects/tracking-projects/recent-projects";

const ORGANIZATION_SLUG = "projects-design-preview";
const HOURS = 3_600_000;
const CROWDIN_PROJECT_LOGO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#2B5CFF"/><text x="32" y="42" text-anchor="middle" fill="white" font-size="28" font-family="system-ui">M</text></svg>',
  );
const projects = [
  {
    id: "marketing",
    name: "Marketing Site",
    description: "Web copy & landing pages",
    source: "native",
    sourceLocale: "en",
    targetLocales: ["fr", "de", "vi", "zh", "ja", "es"],
    openJobCount: 2,
    updatedAt: new Date(Date.now() - 4 * HOURS).toISOString(),
  },
  {
    id: "docs",
    name: "Product Docs",
    description: "Developer documentation",
    source: "native",
    sourceLocale: "en",
    targetLocales: ["fr", "de", "vi", "zh"],
    openJobCount: 1,
    updatedAt: new Date(Date.now() - 72 * HOURS).toISOString(),
  },
  {
    id: "mobile",
    name: "Mobile App",
    description: "iOS & Android strings",
    source: "external_tms",
    externalProviderKind: "crowdin",
    logoUrl: CROWDIN_PROJECT_LOGO,
    sourceLocale: "en",
    targetLocales: ["fr", "de", "vi", "zh", "ja", "es", "ko", "pt", "it", "nl", "ar", "th"],
    openJobCount: 3,
    updatedAt: new Date(Date.now() - 2 * HOURS).toISOString(),
  },
  {
    id: "help",
    name: "Help Center",
    description: "Knowledge base articles",
    source: "external_tms",
    externalProviderKind: "crowdin",
    sourceLocale: "en",
    targetLocales: ["fr", "de", "vi", "zh", "ja", "es", "ko", "pt"],
    openJobCount: 0,
    updatedAt: new Date(Date.now() - 24 * HOURS).toISOString(),
  },
];
const meta = {
  title: "App/Projects/Page",
  component: ProjectsPageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/en/org/${ORGANIZATION_SLUG}/projects` },
    },
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects", () =>
          HttpResponse.json({
            projects: projects.filter((project) => project.source === "native"),
          }),
        ),
        http.get("*/api/orgs/:organizationSlug/tms-provider/connection", () =>
          HttpResponse.json({
            connection: {
              providerKind: "crowdin",
              displayName: "Crowdin",
              validationStatus: "valid",
              validationMessage: null,
            },
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/tms/projects", () =>
          HttpResponse.json({
            projects: projects.filter((project) => project.source === "external_tms"),
          }),
        ),
      ],
    },
  },
  args: { organizationSlug: ORGANIZATION_SLUG, canEditProjects: true },
  loaders: [
    () => {
      recordRecentProjectVisit(ORGANIZATION_SLUG, "help", { visitedAt: 1 });
      recordRecentProjectVisit(ORGANIZATION_SLUG, "marketing", { visitedAt: 2 });
      recordRecentProjectVisit(ORGANIZATION_SLUG, "mobile", { visitedAt: 3 });
      return {};
    },
  ],
} satisfies Meta<typeof ProjectsPageContent>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Mixed: Story = {};
/** A translator, reviewer or member: no create button and no project menus. */
export const ReadOnly: Story = { args: { canEditProjects: false } };
const nothingYet = {
  msw: {
    handlers: [
      http.get("*/v1/orgs/:organizationSlug/projects", () => HttpResponse.json({ projects: [] })),
      http.get("*/api/orgs/:organizationSlug/tms-provider/connection", () =>
        HttpResponse.json({ connection: null }),
      ),
    ],
  },
};
export const FirstVisit: Story = {
  parameters: nothingYet,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Create your first localization project" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Create project" })).toHaveLength(1);
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
  },
};
export const FirstVisitReadOnly: Story = {
  args: { canEditProjects: false },
  parameters: nothingYet,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "No projects yet" }),
    ).toBeInTheDocument();
  },
};
export const SearchAndFilter: Story = {
  decorators: [
    // With external TMS turned on for the workspace.
    (Story) => (
      <AppShellStoreProvider
        defaultNavigationGroups={[]}
        workspaceFeatureFlags={ALL_WORKSPACE_FEATURE_FLAGS}
      >
        <Story />
      </AppShellStoreProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    const table = within(await canvas.findByRole("table", { name: "Projects" }));
    await expect(await table.findByRole("link", { name: "Mobile App" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Hyperlocalise" }));
    await expect(table.queryByRole("link", { name: "Mobile App" })).not.toBeInTheDocument();
    await expect(table.getByRole("link", { name: "Marketing Site" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search" }), "Product");
    await expect(table.getByRole("link", { name: "Product Docs" })).toBeInTheDocument();
    await expect(table.queryByRole("link", { name: "Marketing Site" })).not.toBeInTheDocument();
    await userEvent.clear(canvas.getByRole("searchbox", { name: "Search" }));
    await userEvent.click(canvas.getByRole("button", { name: "All" }));
  },
};

/** Keeps what people change, so the list that is fetched again has it. */
function changingHandlers() {
  let native = projects.filter((project) => project.source === "native");
  return [
    http.get("*/v1/orgs/:organizationSlug/projects", () => HttpResponse.json({ projects: native })),
    http.get("*/v1/orgs/:organizationSlug/project-templates", () =>
      HttpResponse.json({ projectTemplates: [] }),
    ),
    http.post("*/v1/orgs/:organizationSlug/project-templates", () =>
      HttpResponse.json({ projectTemplate: { id: "template_1" } }, { status: 201 }),
    ),
    http.post("*/v1/orgs/:organizationSlug/projects", () => {
      const project = { ...native[0]!, id: "copy", name: "Copy of Marketing Site" };
      native = [project, ...native];
      return HttpResponse.json({ project }, { status: 201 });
    }),
    http.patch("*/v1/orgs/:organizationSlug/projects/:projectId", ({ params }) =>
      HttpResponse.json({ project: native.find(({ id }) => id === params.projectId) }),
    ),
    http.delete("*/v1/orgs/:organizationSlug/projects/:projectId", ({ params }) => {
      native = native.filter(({ id }) => id !== params.projectId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

type PlayContext = Parameters<NonNullable<Story["play"]>>[0];

async function chooseFromMenu({ canvas, userEvent }: PlayContext, name: string, item: string) {
  await userEvent.click(await canvas.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: `${item}...` }));
}

async function expectInRow(canvas: PlayContext["canvas"], name: string, mark: string) {
  const text = await canvas.findByText(mark);
  await waitFor(() => expect(text).toBeVisible());
  await expect(text.closest("tr")).toHaveTextContent(name);
}

const changing = () => ({
  msw: { handlers: [...changingHandlers(), ...meta.parameters.msw.handlers] },
});

/** The new row is tinted. */
export const Copied: Story = {
  parameters: changing(),
  play: async (context) => {
    await chooseFromMenu(context, "Marketing Site", "Copy project");
    const dialog = await screen.findByRole("dialog");
    await context.userEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await expectInRow(context.canvas, "Copy of Marketing Site", "Created");
  },
};

export const Edited: Story = {
  parameters: changing(),
  play: async (context) => {
    await chooseFromMenu(context, "Product Docs", "Edit project");
    const dialog = await screen.findByRole("dialog");
    await context.userEvent.click(within(dialog).getByRole("button", { name: "Save project" }));
    await expectInRow(context.canvas, "Product Docs", "Saved");
  },
};

export const SavedAsTemplate: Story = {
  args: { canManageTemplates: true },
  parameters: changing(),
  play: async (context) => {
    await chooseFromMenu(context, "Product Docs", "Save as template");
    const dialog = await screen.findByRole("dialog");
    await context.userEvent.click(within(dialog).getByRole("button", { name: "Save template" }));
    await expectInRow(context.canvas, "Product Docs", "Template saved");
  },
};

/** The row says so where it was, and then goes. */
export const Deleted: Story = {
  parameters: changing(),
  play: async (context) => {
    await chooseFromMenu(context, "Product Docs", "Delete project");
    const dialog = await screen.findByRole("alertdialog");
    await context.userEvent.type(within(dialog).getByRole("textbox"), "Product Docs");
    await context.userEvent.click(within(dialog).getByRole("button", { name: "Delete project" }));
    await expectInRow(context.canvas, "Product Docs", "Deleted");
    await expect(
      context.canvas.queryByRole("button", { name: "Actions for Product Docs" }),
    ).toBeNull();
  },
};
