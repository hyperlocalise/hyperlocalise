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
/** Stable fingerprint of server-backed form fields so refetches do not wipe edits. */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";

import { AppShellStoryFrame } from "@/components/app-shell/app-shell.stories.fixture";
import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";

import type { ApiProject } from "../../../_components/project-list";
import { ProjectSettingsPageContent } from "./project-settings-page-content";

const PATH = "*/v1/orgs/acme/projects/project_1";
const API_PATH = "/api/orgs/:organizationSlug";

const project: ApiProject = {
  id: "project_1",
  name: "Checkout",
  identifier: "CHK",
  description: "The checkout and payment pages. Ask the payments team before a release.",
  translationContext:
    "Keep product names in English. Use an informal tone, and keep buttons under 20 characters.",
  createdAt: "2026-11-02T09:00:00Z",
  updatedAt: "2026-12-20T09:00:00Z",
  source: "native",
  sourceLocale: "en-US",
  targetLocales: ["fr-FR", "de-DE", "ja-JP", "pt-BR"],
  defaultJobTemplateId: "template_1",
  isActive: true,
};

const behavior = {
  automaticallyGroupIdenticalStrings: true,
  groupingRevision: 0,
  approvedTranslationsOnSourceChange: "needs_review",
  deliveryRequirement: "one_review",
  sourceTextEditable: false,
  sourceReviewRequired: true,
  aiDisabled: false,
  aiDisabledBy: null,
  pretranslation: {
    memoryThreshold: 100,
    confirmExactMatches: true,
    lockExactMatches: false,
    aiFill: true,
    memoryExamples: true,
    strictTerminology: false,
  },
  placeholderPatterns: ["%[a-z]+%"],
  canManage: true,
};

const memory = {
  source: "native",
  status: "active",
  priority: 0,
  writable: true,
  autoPromote: true,
  pendingPromotionCount: null,
  matchPenalty: 0,
};

function handlers(change: Partial<ApiProject> = {}) {
  return [
    http.get(PATH, () => HttpResponse.json({ project: { ...project, ...change } })),
    http.get(`${PATH}/content-editor-behavior`, () =>
      HttpResponse.json({ contentEditorBehavior: behavior }),
    ),
    http.get("*/v1/orgs/acme/job-templates", () =>
      HttpResponse.json({ jobTemplates: [{ id: "template_1", name: "Translate and review" }] }),
    ),
    http.get(`${PATH}/access-grants`, () =>
      HttpResponse.json({
        grants: [
          {
            id: "grant_1",
            principal: { kind: "team", teamId: "team_2", teamName: "Nordic linguists" },
            role: "translator",
            locales: ["de-DE"],
            createdAt: "2026-12-01T09:00:00Z",
            updatedAt: "2026-12-01T09:00:00Z",
          },
        ],
        owningTeam: { id: "team_1", name: "Core translators", slug: "core" },
        owningTeamLocales: ["fr-FR"],
        targetLocales: project.targetLocales,
      }),
    ),
    http.get(`${PATH}/access-people`, () =>
      HttpResponse.json({
        people: [
          {
            workosUserId: "user_ada",
            email: "ada@example.com",
            firstName: "Ada",
            lastName: "Lovelace",
            avatarUrl: null,
            access: [{ kind: "workspace_role", locales: [] }],
          },
          {
            workosUserId: "user_marie",
            email: "marie@example.com",
            firstName: "Marie",
            lastName: "Dupont",
            avatarUrl: null,
            access: [{ kind: "direct_grant", role: "reviewer", locales: ["fr-FR"] }],
          },
        ],
      }),
    ),
    http.get(`${PATH}/translation-memories`, () =>
      HttpResponse.json({
        attachments: [
          { ...memory, memoryId: "tm_1", memoryName: "Checkout working TM", role: "working" },
          {
            ...memory,
            memoryId: "tm_2",
            memoryName: "Brand master TM",
            role: "master",
            pendingPromotionCount: 12,
          },
          {
            ...memory,
            memoryId: "tm_3",
            memoryName: "Legal reference",
            role: "reference",
            matchPenalty: 10,
          },
        ],
      }),
    ),
    http.get(`${PATH}/issue-sheet/columns`, () =>
      HttpResponse.json({
        columns: [
          { id: "col_1", key: "product_area", label: "Product area", type: "text" },
          { id: "col_2", key: "sprint", label: "Sprint", type: "select", icon: "flag" },
        ].map((column) => ({
          layer: "custom",
          config: {},
          sortOrder: 0,
          hidden: false,
          icon: null,
          ...column,
        })),
      }),
    ),
    http.get(`${PATH}/issue-sheet/template-config`, () =>
      HttpResponse.json({
        templateConfig: { defaultTemplateKey: null, assigneeByTemplate: [] },
      }),
    ),
    http.get(`${PATH}/issue-sheet/assignable-members`, () => HttpResponse.json({ members: [] })),
    http.get(`${API_PATH}/projects/:projectId/repositories`, () =>
      HttpResponse.json({
        projectRepositories: {
          source: "project",
          editable: true,
          repositories: [
            { provider: "github", fullName: "acme/web", label: "Web", pathHint: "src/**" },
            { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
          ],
        },
      }),
    ),
    ...autumnMswHandlers(),
  ];
}

function section(name: string) {
  return {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/projects/project_1/settings",
        query: { section: name },
      },
    },
  };
}

const meta = {
  title: "App/Project settings/Page",
  component: ProjectSettingsPageContent,
  args: {
    organizationSlug: "acme",
    projectId: "project_1",
    canManageCatBehavior: true,
    canManageSync: true,
    canManageQueries: true,
  },
  parameters: { layout: "fullscreen", msw: { handlers: handlers() }, ...section("general") },
  render: (args) => (
    <AppShellStoryFrame>
      <ProjectSettingsPageContent {...args} />
    </AppShellStoryFrame>
  ),
} satisfies Meta<typeof ProjectSettingsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "General" })).toBeInTheDocument();
    await expect(await canvas.findByRole("switch")).toBeChecked();
  },
};

export const StyleGuide: Story = { parameters: section("style-guide") };

export const Locales: Story = { parameters: section("locales") };

export const People: Story = {
  parameters: section("people"),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Nordic linguists")).toBeInTheDocument();
  },
};

export const IssueTemplates: Story = { parameters: section("issue-templates") };

export const IssueColumns: Story = {
  parameters: section("issue-columns"),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Product area")).toBeInTheDocument();
  },
};

export const ContentEditor: Story = {
  parameters: section("content-editor"),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("combobox", { name: "Deliver translations" }),
    ).toBeInTheDocument();
  },
};

export const TranslationMemories: Story = {
  parameters: section("translation-memories"),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Brand master TM")).toBeInTheDocument();
  },
};

export const Repositories: Story = {
  parameters: section("repositories"),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("acme/web")).toBeInTheDocument();
  },
};

export const Cli: Story = { parameters: section("cli") };

/** People who may only look see values and the reason, not faded controls. */
export const ViewOnly: Story = {
  args: { canManageCatBehavior: false, canManageSync: false, canManageQueries: false },
  parameters: section("content-editor"),
};

/** A project of a connected TMS keeps its name, description and languages there. */
export const ConnectedTms: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        source: "external_tms",
        externalProviderKind: "crowdin",
        externalProjectId: "482913",
        externalProjectUrl: "https://crowdin.com/project/checkout",
      }),
    },
  },
};
