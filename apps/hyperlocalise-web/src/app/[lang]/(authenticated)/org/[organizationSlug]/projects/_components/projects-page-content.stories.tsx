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
import { expect, within } from "storybook/test";
import { ProjectsPageContent } from "./projects-page-content";
import { recordRecentProjectVisit } from "./recent-projects";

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
  play: async ({ canvas, userEvent }) => {
    const table = within(await canvas.findByRole("table", { name: "Projects" }));
    await expect(await table.findByRole("link", { name: "Mobile App" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("tab", { name: "Hyperlocalise" }));
    await expect(table.queryByRole("link", { name: "Mobile App" })).not.toBeInTheDocument();
    await expect(table.getByRole("link", { name: "Marketing Site" })).toBeInTheDocument();
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search" }), "Product");
    await expect(table.getByRole("link", { name: "Product Docs" })).toBeInTheDocument();
    await expect(table.queryByRole("link", { name: "Marketing Site" })).not.toBeInTheDocument();
    await userEvent.clear(canvas.getByRole("searchbox", { name: "Search" }));
    await userEvent.click(canvas.getByRole("tab", { name: "All" }));
  },
};
