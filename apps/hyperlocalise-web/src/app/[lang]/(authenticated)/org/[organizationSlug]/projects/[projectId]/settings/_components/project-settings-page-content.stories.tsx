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
import { expect, waitFor } from "storybook/test";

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

type PageData = {
  project?: Partial<ApiProject>;
  behavior?: Partial<typeof behavior>;
  jobTemplates?: object[];
  access?: object;
  people?: object[];
  memories?: object[];
  columns?: object[];
  repositories?: object;
};

const demo = {
  jobTemplates: [{ id: "template_1", name: "Translate and review" }],
  access: {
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
  },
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
  memories: [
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
  columns: [
    { id: "col_1", key: "product_area", label: "Product area", type: "text" },
    { id: "col_2", key: "sprint", label: "Sprint", type: "select", icon: "flag" },
  ],
  repositories: {
    source: "project",
    editable: true,
    repositories: [
      { provider: "github", fullName: "acme/web", label: "Web", pathHint: "src/**" },
      { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
    ],
  },
};

const columnDefaults = {
  layer: "custom",
  config: {},
  sortOrder: 0,
  hidden: false,
  icon: null,
};

function handlers(data: PageData = {}) {
  const { project: change, behavior: behaviorChange, ...lists } = data;
  const page = { ...demo, ...lists };
  return [
    http.get(PATH, () => HttpResponse.json({ project: { ...project, ...change } })),
    http.get(`${PATH}/content-editor-behavior`, () =>
      HttpResponse.json({ contentEditorBehavior: { ...behavior, ...behaviorChange } }),
    ),
    http.get("*/v1/orgs/acme/job-templates", () =>
      HttpResponse.json({ jobTemplates: page.jobTemplates }),
    ),
    http.get(`${PATH}/access-grants`, () => HttpResponse.json(page.access)),
    http.get(`${PATH}/access-people`, () => HttpResponse.json({ people: page.people })),
    http.get(`${PATH}/translation-memories`, () =>
      HttpResponse.json({ attachments: page.memories }),
    ),
    http.get(`${PATH}/issue-sheet/columns`, () =>
      HttpResponse.json({
        columns: page.columns.map((column) => ({ ...columnDefaults, ...column })),
      }),
    ),
    http.get(`${PATH}/issue-sheet/template-config`, () =>
      HttpResponse.json({
        templateConfig: { defaultTemplateKey: null, assigneeByTemplate: [] },
      }),
    ),
    http.get(`${PATH}/issue-sheet/assignable-members`, () => HttpResponse.json({ members: [] })),
    http.get(`${API_PATH}/projects/:projectId/repositories`, () =>
      HttpResponse.json({ projectRepositories: page.repositories }),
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
        project: {
          source: "external_tms",
          externalProviderKind: "crowdin",
          externalProjectId: "482913",
          externalProjectUrl: "https://crowdin.com/project/checkout",
        },
      }),
    },
  },
};

const LOCALES_40 =
  "ar-SA bg-BG bn-BD ca-ES cs-CZ da-DK de-AT de-CH de-DE el-GR es-419 es-ES es-MX et-EE fa-IR fi-FI fr-CA fr-FR he-IL hi-IN hu-HU id-ID it-IT ja-JP ko-KR lt-LT lv-LV ms-MY nb-NO nl-NL pl-PL pt-BR ro-RO ru-RU sr-Latn-RS sw-UG th-TH uk-UA vi-VN zh-Hant-TW".split(
    " ",
  );

const access = (kind: string, change: object = {}) => ({ kind, locales: [], ...change });

/** Real values at their longest, shortest and emptiest: the most that each field allows. */
const worst: PageData = {
  project: {
    name: "Benachrichtigungseinstellungen und Bestellbestätigungen, Northwind Industries Holdings (EMEA) v12 [approved by legal]",
    identifier: "NORTHWIND2",
    description:
      "Ask the payments team before a release.\n\nhttps://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved\n<b>Don't</b> rename &amp; keep **bold** marks.",
    translationContext: "",
    targetLocales: LOCALES_40,
    sourceLocaleLocked: true,
    defaultJobTemplateId: "template_long",
  },
  behavior: {
    automaticallyGroupIdenticalStrings: false,
    pretranslation: {
      memoryThreshold: 100,
      confirmExactMatches: false,
      lockExactMatches: false,
      aiFill: false,
      memoryExamples: true,
      strictTerminology: false,
    },
    placeholderPatterns: [
      "\\{\\{\\s*[A-Za-z_][A-Za-z0-9_.]*(?:\\|[a-z]+(?::[^}]+)?)*\\s*\\}\\}",
      "%(?:\\d+\\$)?[-+ 0#]*(?:\\d+|\\*)?(?:\\.(?:\\d+|\\*))?(?:hh?|ll?|[jztL])?[diouxXeEfFgGaAcspn%]",
    ],
  },
  jobTemplates: [
    {
      id: "template_long",
      name: "Translate, review by two linguists, legal sign-off and final proofread (EMEA launch, Q3)",
    },
  ],
  access: {
    grants: [
      {
        id: "grant_long",
        principal: {
          kind: "user",
          workosUserId: "user_bart",
          email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
        },
        role: "reviewer",
        locales: LOCALES_40.slice(0, 24),
      },
      {
        id: "grant_short",
        principal: { kind: "team", teamId: "team_3", teamName: "J" },
        role: "manager",
        locales: [],
      },
      {
        id: "grant_team",
        principal: {
          kind: "team",
          teamId: "team_4",
          teamName:
            "customer-feedback-from-enterprise-onboarding-and-localisation-quality-assurance",
        },
        role: "translator",
        locales: ["sr-Latn-RS"],
      },
    ].map((grant) => ({
      ...grant,
      createdAt: "2026-12-01T09:00:00Z",
      updatedAt: "2026-12-01T09:00:00Z",
    })),
    owningTeam: {
      id: "team_1",
      name: "Lokalisierungsqualitätssicherung und Übersetzungsmanagement (Northwind Holdings)",
      slug: "core",
    },
    owningTeamLocales: LOCALES_40.slice(0, 24),
    targetLocales: LOCALES_40,
  },
  people: [
    {
      workosUserId: "user_1",
      email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
      firstName: "Aleksandra",
      lastName: "Wiśniewska-Kowalczyk Oberhauser-Wettstein",
      avatarUrl: "https://example.com/missing.png",
      access: [
        access("workspace_role"),
        access("owning_team", {
          teamId: "team_1",
          teamName: "Lokalisierungsqualitätssicherung und Übersetzungsmanagement",
        }),
        access("team_grant", {
          teamId: "team_4",
          teamName: "customer-feedback-from-enterprise-onboarding",
          role: "translator",
        }),
      ],
    },
    {
      workosUserId: "user_2",
      email: "first.last+billing-notifications@sub.department.region.example.test",
      firstName: null,
      lastName: null,
      avatarUrl: null,
      access: [access("direct_grant", { role: "reviewer", locales: LOCALES_40.slice(0, 24) })],
    },
    {
      workosUserId: "user_3",
      email: "a@b.test",
      firstName: "J",
      lastName: "",
      avatarUrl: null,
      access: [access("direct_grant", { role: "viewer", locales: ["fr-FR"] })],
    },
    {
      workosUserId: "user_4",
      email: "noor@example.org",
      firstName: "نور الهدى",
      lastName: "عبد الرحمن",
      avatarUrl: null,
      access: [access("direct_grant", { role: "manager" })],
    },
    {
      workosUserId: "user_5",
      email: "fox@example.org",
      firstName: "🦊",
      lastName: "Đặng Thị Ngọc Hân",
      avatarUrl: null,
      access: [access("workspace_role")],
    },
  ],
  memories: [
    {
      ...memory,
      memoryId: "tm_1",
      memoryName:
        "Q3 launch — FINAL (revised) v12 [approved by legal] Northwind Industries Holdings EMEA.tmx",
      role: "master",
      matchPenalty: 10,
      pendingPromotionCount: 1284567,
    },
    {
      ...memory,
      memoryId: "tm_2",
      memoryName:
        "IMG_20250914_183022_HDR_portrait_edited_edited_translation_memory_export_final_final",
      role: "reference",
      source: "external_tms",
    },
    { ...memory, memoryId: "tm_3", memoryName: "J", role: "reference", pendingPromotionCount: 1 },
  ],
  columns: [
    {
      id: "col_1",
      key: "customer_feedback_from_enterprise_onboarding_and_localisation_quality",
      label: "Kundenrückmeldungen aus der Einführungsphase bei Unternehmenskunden (Northwind)",
      type: "long_text",
      hidden: true,
    },
    { id: "col_2", key: "q", label: "Q", type: "user" },
    { id: "col_3", key: "sprint", label: "Benachrichtigungseinstellungen", type: "enrichment" },
  ],
  repositories: {
    source: "project",
    editable: true,
    repositories: [
      {
        provider: "github",
        fullName:
          "northwind-industries-holdings/customer-notification-preferences-service-monorepo",
        label: "Benachrichtigungseinstellungen (EMEA)",
        pathHint:
          "apps/mobile/ios/Sources/Resources/**/*.strings, apps/mobile/android/app/src/main/res/values*/**",
      },
      { provider: "gitlab", fullName: "a/b", label: null, pathHint: null },
      ...Array.from({ length: 8 }, (_, index) => ({
        provider: "bitbucket",
        fullName: `acme/service-${index + 1}`,
        label: null,
        pathHint: null,
      })),
    ],
  },
};

const nothing: PageData = {
  project: { description: "", translationContext: "", targetLocales: [], sourceLocale: "" },
  behavior: { placeholderPatterns: [] },
  jobTemplates: [],
  access: { grants: [], owningTeam: null, owningTeamLocales: [], targetLocales: [] },
  people: [],
  memories: [],
  columns: [],
  repositories: { source: "project", editable: true, repositories: [] },
};

/** Switches and selects also have a hidden field for forms, which stands anywhere. */
const PRESSABLE = ":is(button, a, textarea, input):not([aria-hidden=true])";

function dataStory(data: PageData, name: string): Story {
  return {
    parameters: { msw: { handlers: handlers(data) }, ...section(name) },
    play: async ({ canvas, canvasElement }) => {
      await canvas.findByRole("heading", { level: 1 });
      await waitFor(() =>
        expect(canvasElement.querySelector("[data-slot=skeleton], [data-slot=spinner]")).toBeNull(),
      );
      const page = canvas.getByTestId("page-project-settings");
      const { left, right } = page.getBoundingClientRect();
      // Nothing that people press is pushed out of the page.
      for (const control of page.querySelectorAll(PRESSABLE)) {
        const box = control.getBoundingClientRect();
        if (box.width === 0) continue;
        await expect(box.right).toBeLessThanOrEqual(right + 1);
        await expect(box.left).toBeGreaterThanOrEqual(left - 1);
      }
    },
  };
}

export const WorstCaseGeneral = dataStory(worst, "general");
export const WorstCaseStyleGuide = dataStory(worst, "style-guide");
export const WorstCaseLocales = dataStory(worst, "locales");
export const WorstCasePeople = dataStory(worst, "people");
export const WorstCaseIssueColumns = dataStory(worst, "issue-columns");
export const WorstCaseContentEditor = dataStory(worst, "content-editor");
export const WorstCaseTranslationMemories = dataStory(worst, "translation-memories");
export const WorstCaseRepositories = dataStory(worst, "repositories");
export const WorstCaseCli = dataStory(worst, "cli");

export const NothingYetLocales: Story = {
  ...dataStory(nothing, "locales"),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/^None yet/)).toBeInTheDocument();
    await expect(canvas.queryByText("fr-FR")).not.toBeInTheDocument();
  },
};
export const NothingYetPeople = dataStory(nothing, "people");
export const NothingYetIssueColumns = dataStory(nothing, "issue-columns");
export const NothingYetTranslationMemories = dataStory(nothing, "translation-memories");
export const NothingYetRepositories = dataStory(nothing, "repositories");
