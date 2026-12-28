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
import type { Editor } from "@tiptap/core";
import { delay, http, HttpResponse } from "msw";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { WorkspaceNewJobDialog } from "./workspace-new-job-dialog";
import { createProjectFileRecord } from "../../projects/[projectId]/files/_components/project-files.fixture";
import {
  initialPreferences,
  managedMachineTranslationEngines,
} from "@/lib/providers/shared/model-preferences";
import { jobCostEstimate, jobCostHandler } from "@/components/model-picker/job-cost.fixture";
import { longJobContext } from "@/packages/jobs/editing-jobs/long-job-context.fixture";
import {
  createJobDialogMswHandlers,
  createJobDialogNativeProjectId,
  createJobDialogOrganizationSlug,
} from "./create-job-dialog-msw-handlers";

const meta = {
  title: "App/Jobs/Create Dialog",
  component: WorkspaceNewJobDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: createJobDialogMswHandlers,
    },
  },
  args: {
    open: true,
    organizationSlug: createJobDialogOrganizationSlug,
    projectId: createJobDialogNativeProjectId,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE", "ja-JP"],
    onOpenChange: fn(),
    onCreated: fn(),
  },
} satisfies Meta<typeof WorkspaceNewJobDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "New job" })).toBeInTheDocument();
    await expect(await screen.findByLabelText("Title")).toBeInTheDocument();
    await expect(await screen.findByLabelText("Description")).toBeInTheDocument();
    await expect(screen.queryByLabelText("Source language")).not.toBeInTheDocument();
    await expect(await screen.findByRole("button", { name: /^Job type:/ })).toHaveTextContent(
      "Translation",
    );
    await expect(
      await screen.findByRole("button", { name: /^Target languages:/ }),
    ).toHaveTextContent("All 3 languages");
    await expect(await screen.findByRole("button", { name: /^Assignees:/ })).toHaveTextContent(
      "Hyperlocalise agent",
    );
    await expect(await screen.findByRole("button", { name: "Create job" })).toBeInTheDocument();

    const files = await screen.findByRole("group", { name: "Files" });
    await expect(files).toBeInTheDocument();
    await expect(
      await screen.findByRole("checkbox", { name: "marketing/home.json" }),
    ).not.toBeChecked();
    await expect(
      await screen.findByRole("checkbox", { name: "marketing/pricing.json" }),
    ).not.toBeChecked();
    await expect(
      await screen.findByRole("button", { name: "Collapse marketing" }),
    ).toBeInTheDocument();
    await expect(
      screen.queryByRole("checkbox", { name: "marketing/campaigns/spring.json" }),
    ).not.toBeInTheDocument();
  },
};

/** Lara for one job: what it costs and what it ignores show before the job is created. */
export const LaraSelected: Story = {
  parameters: {
    msw: {
      handlers: [
        jobCostHandler(
          jobCostEstimate({
            languages: [{ locale: "fr-FR", characters: 123_000, words: 20_500, costUsd: 12.3 }],
            basis: ["engine_price"],
            uncountedFiles: 1,
            amounts: { costUsd: 12.3, leftUsd: 14.3, grantedUsd: 50 },
          }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(await screen.findByRole("combobox", { name: /Model for this job/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Lara" }));
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("button", { name: "about $12.30" }));
    await waitFor(() => expect(screen.getByText(/20,500 words \(/)).toBeVisible());
  },
};

/** Japanese and German have a model of their own, so the job uses three. */
export const LanguagesWithOwnModel: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("/api/orgs/:organizationSlug/provider-credential/models", () =>
          HttpResponse.json({
            models: {
              canManage: false,
              connections: [],
              engineConnections: [],
              preferences: {
                ...initialPreferences(),
                translationByLocale: {
                  ja: { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" },
                  de: { source: "managed", provider: "lara", id: "lara" },
                },
              },
              machineTranslationEngines: managedMachineTranslationEngines,
            },
          }),
        ),
        jobCostHandler((parts) => {
          const languages = parts.flatMap(({ model, jobs }) =>
            jobs.flatMap((job) =>
              (job.type === "file" ? job.fileInput : job.keysInput).targetLocales.map((locale) => ({
                locale,
                characters: 41_000,
                words: 6_800,
                costUsd: model.provider === "lara" ? 4.1 : 2,
              })),
            ),
          );
          return jobCostEstimate({
            languages,
            basis: ["engine_price", "past_jobs"],
            amounts: {
              costUsd: languages.reduce((sum, { costUsd }) => sum + costUsd, 0),
              leftUsd: 14.3,
              grantedUsd: 50,
            },
          });
        }),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: "Models by language" })).getByText(
          "Claude Sonnet 4.6",
        ),
      ).toBeVisible(),
    );
    await expect(screen.getByText(/billed per source character/)).toBeInTheDocument();
    // German on Lara, and two languages on other models.
    await expect(await screen.findByRole("button", { name: "about $8.10" })).toBeInTheDocument();
    // A model picked for the job is used for all its languages.
    await userEvent.click(screen.getByRole("combobox", { name: /Model for this job/ }));
    await userEvent.click(await screen.findByRole("option", { name: "GPT-6 Astra" }));
    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Models by language" })).toBeNull(),
    );
    await userEvent.click(screen.getByRole("combobox", { name: /Model for this job/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Use translation default/ }));
  },
};

/** One job per file, with a count of files and Stop. The dialog can't close meanwhile. */
export const CreatingJobs: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/projects/:projectId/jobs", async () => {
          await delay("infinite");
          return new HttpResponse(null, { status: 204 });
        }),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    await userEvent.click(screen.getByRole("button", { name: "Create job" }));
    await expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  },
};

/** Two people share the strings of the picked files by words, each with a proofread after it. */
export const SplitByWords: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Handbook");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Berg/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: /^Split:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Split by words/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Then proofread/ }));
    await expect(await screen.findByRole("button", { name: /Split by words/ })).toBeInTheDocument();
  },
};

/** Fills the editor as formatted text; pasting plain markdown would keep its marks as text. */
async function writeMarkdown(field: HTMLElement, markdown: string) {
  const { editor } = field as HTMLElement & { editor?: Editor };
  await waitFor(() =>
    editor?.commands.setContent(markdown, { contentType: "markdown", emitUpdate: true }),
  );
}

/** A whole brief as context: ten or so lines show, the files stay in view, and Expand gives it room. */
export const LongContext: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes · JP + KO");
    await writeMarkdown(screen.getByLabelText("Description"), longJobContext);
    await expect(await screen.findByRole("group", { name: "Files" })).toBeVisible();
    await expect(await screen.findByRole("button", { name: "Expand" })).toBeVisible();
  },
};

/** The context fills the dialog. Escape goes back to the job and keeps the text. */
export const LongContextExpanded: Story = {
  play: async (context) => {
    const { userEvent } = context;
    await LongContext.play?.(context);
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    await expect(await screen.findByRole("button", { name: "Back to the job" })).toBeVisible();
    await expect(screen.queryByLabelText("Title")).not.toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Description")).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await expect(await screen.findByRole("button", { name: "Create job" })).toBeVisible();
    await expect(screen.getByLabelText("Description")).toHaveTextContent("About this release");
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
  },
};

const member = (id: string, displayName: string, email: string) => ({
  userId: `id_${id}`,
  workosUserId: `user_${id}`,
  displayName,
  email,
  status: "active",
});

const templateHandler = http.get("*/v1/orgs/:organizationSlug/job-templates", () =>
  HttpResponse.json({
    jobTemplates: [
      {
        id: "tmpl_mtpe",
        name: "AI translation, post-edit and proofread",
        description: "",
        revision: 1,
        head: "ai_translate",
        steps: [
          { id: "pe", step: "post_edit", assignment: { mode: "at_apply" } },
          { id: "pr", step: "proofread", assignment: { mode: "at_apply" } },
        ],
        archivedAt: null,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
  }),
);

const applyHandler = http.post("*/v1/orgs/:organizationSlug/job-templates/:id/apply", () =>
  HttpResponse.json({
    application: {
      jobCount: 6,
      chains: [1, 2, 3].map((chain) => ({ chainId: `chain_${chain}`, jobs: [] })),
    },
  }),
);

/** Two translators, a proofreader after them and a date: every person has their avatar. */
export const ForPeople: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/members", () =>
          HttpResponse.json({
            members: [
              member("mina", "Mina Chen", "mina@example.com"),
              member("otto", "Otto Berg", "otto@example.com"),
              member(
                "aleksandra",
                "Aleksandra Wiśniewska-Kowalczyk",
                "aleksandra.wisniewska-kowalczyk@northwind-holdings.example.com",
              ),
            ],
          }),
        ),
        templateHandler,
        ...createJobDialogMswHandlers,
      ],
    },
  },
  args: { projectDueAt: "2099-01-09T12:00:00.000Z" },
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes · JP + KO");
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Select all files in marketing" }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Berg/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Aleksandra/ }));
    await expect(
      await screen.findByRole("button", {
        name: "Proofreader: Then proofread by Aleksandra Wiśniewska-Kowalczyk",
      }),
    ).toBeInTheDocument();
  },
};

/** The proofreader also translates. The dialog says so before anything is made. */
export const ProofreaderTranslates: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await expect(await screen.findByRole("alert")).toHaveTextContent(/review their own work/);
    await userEvent.click(screen.getByRole("button", { name: "Create job" }));
    await expect(await screen.findByText(/^\d+ fields? to fix$/)).toBeInTheDocument();
  },
};

/** The template makes the jobs, so only what it needs is left to choose. */
export const WithJobTemplate: Story = {
  parameters: {
    msw: { handlers: [templateHandler, applyHandler, ...createJobDialogMswHandlers] },
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Job template:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /AI translation/ }));
    await expect(
      await screen.findByRole("combobox", { name: "Who does Post-edit" }),
    ).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: /^Assignees:/ })).not.toBeInTheDocument();
  },
};

/** What people typed stays, and the dialog says why it didn't work. */
export const NotCreated: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/projects/:projectId/jobs", () =>
          HttpResponse.json({ error: "locked", message: "The file is locked." }, { status: 409 }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByRole("button", { name: "Create job" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("The file is locked.");
    await expect(screen.getByLabelText("Title")).toHaveValue("Release notes");
  },
};

export const FilesNotLoaded: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files", () =>
          HttpResponse.json({ error: "unavailable" }, { status: 500 }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
};

const WORST_LOCALES = [
  "fr-FR",
  "fr-CA",
  "de-DE",
  "de-CH",
  "ja-JP",
  "ko-KR",
  "zh-CN",
  "zh-TW",
  "zh-HK",
  "pt-BR",
  "pt-PT",
  "es-ES",
  "es-MX",
  "it-IT",
  "nl-NL",
  "sv-SE",
  "nb-NO",
  "da-DK",
  "fi-FI",
  "pl-PL",
];

/** Long names, many files and locales, and files that other jobs already have. */
export const WorstCase: Story = {
  args: { targetLocales: WORST_LOCALES },
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files", () =>
          HttpResponse.json({
            files: Array.from({ length: 212 }, (_, index) => {
              const name = `Q${(index % 4) + 1}-regulatory-disclosures-european-markets-final-reviewed-v${index + 1}.json`;
              return createProjectFileRecord({
                sourcePath: `legal/regulatory-affairs-and-customer-communications-emea/${name}`,
                storedFileId: `file_${index}`,
                filename: name,
                inOpenJob: index % 3 === 0,
              });
            }),
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/members", () =>
          HttpResponse.json({
            members: [
              member(
                "bart",
                "Bartholomew Fitzgerald-Montgomery of Northwind",
                "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
              ),
              member("jo", "Jo", "jo@example.com"),
              member("aleksandra", "Aleksandra Wiśniewska-Kowalczyk", "a@example.com"),
            ],
          }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.type(
      screen.getByLabelText("Title"),
      "Quarterly regulatory disclosures and checkout copy refresh for all European markets",
    );
    await userEvent.click(await screen.findByRole("button", { name: "Select all" }));
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Expand regulatory-affairs-and-customer-communications-emea",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Bartholomew/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Jo/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Aleksandra/ }));
  },
};
