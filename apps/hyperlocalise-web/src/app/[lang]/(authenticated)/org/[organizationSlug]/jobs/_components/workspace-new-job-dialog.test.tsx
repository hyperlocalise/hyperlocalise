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
// @vitest-environment happy-dom

import { jobCostEstimate } from "@/components/model-picker/job-cost.fixture";
import { initialPreferences } from "@/lib/providers/shared/model-preferences";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { WorkspaceNewJobDialog } from "./workspace-new-job-dialog";

const apiMocks = vi.hoisted(() => ({
  nativeFilesGet: vi.fn(),
  nativeMembersList: vi.fn(),
  nativeJobsPost: vi.fn(),
  createSplit: vi.fn(),
  estimatePost: vi.fn(),
  nativeFileProgress: vi.fn(),
  teamsList: vi.fn(),
  jobTemplatesGet: vi.fn(),
  jobTemplateApplyPost: vi.fn(),
  providerFilesGet: vi.fn(),
  providerMembersGet: vi.fn(),
  providerJobsPost: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "provider-credential": {
            models: {
              $get: async () =>
                jsonResponse({
                  models: {
                    canManage: false,
                    connections: [],
                    engineConnections: [],
                    preferences: initialPreferences(),
                    machineTranslationEngines: [
                      { provider: "lara", id: "lara" },
                      { provider: "lara", id: "lara-think-low" },
                    ],
                  },
                }),
            },
          },
          projects: {
            ":projectId": {
              jobs: { $post: apiMocks.nativeJobsPost },
              "job-cost-estimates": { $post: apiMocks.estimatePost },
            },
          },
        },
      },
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      job: {
        createSplit: apiMocks.createSplit,
      },
      member: {
        list: apiMocks.nativeMembersList,
      },
      team: {
        list: apiMocks.teamsList,
      },
      project: {
        files: (slug: string, projectId: string, query?: unknown) =>
          projectId.startsWith("ext:")
            ? apiMocks.providerFilesGet(slug, projectId, query)
            : apiMocks.nativeFilesGet(slug, projectId, query),
        fileProgress: apiMocks.nativeFileProgress,
      },
      tms: {
        listProjectMembers: apiMocks.providerMembersGet,
        createProjectJobs: apiMocks.providerJobsPost,
      },
      jobTemplate: {
        list: apiMocks.jobTemplatesGet,
        apply: apiMocks.jobTemplateApplyPost,
      },
    },
    loading: false,
  }),
}));

vi.mock("@/packages/documents/editing-markdown/markdown-editor", () => ({
  MarkdownEditor: ({
    value,
    onChange,
    ariaLabel,
  }: {
    value: string;
    onChange: (next: string) => void;
    ariaLabel?: string;
  }) => (
    <textarea
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    success: apiMocks.toastSuccess,
    error: apiMocks.toastError,
    warning: apiMocks.toastWarning,
    info: apiMocks.toastInfo,
  },
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const nativeFiles = [
  createProjectFileRecord(),
  createProjectFileRecord({
    sourcePath: "marketing/pricing.json",
    storedFileId: "file_pricing_json",
    filename: "pricing.json",
  }),
  createProjectFileRecord({
    sourcePath: "marketing/campaigns/spring.json",
    storedFileId: "file_spring_json",
    filename: "spring.json",
  }),
];

const nativeMembers = [
  {
    userId: "id_mina",
    workosUserId: "user_mina",
    displayName: "Mina Chen",
    email: "mina@example.com",
    status: "active",
  },
  {
    userId: "id_omar",
    workosUserId: "user_omar",
    displayName: "Omar Haddad",
    email: "omar@example.com",
    status: "active",
  },
];

function fileProgress(sourcePath: string, total: number, translated: number) {
  return {
    sourcePath,
    translationProgress: 0,
    approvalProgress: 0,
    phrases: { total, translated, approved: 0 },
  };
}

const providerFiles = [
  {
    sourcePath: "locales/home.json",
    filename: "home.json",
    provider: { externalResourceId: "crowdin_file_home", resourceType: "file" },
  },
];

const providerMembers = [
  {
    externalUserId: "crowdin_mina",
    username: "mina",
    displayName: "Mina Chen",
    role: "translator",
  },
];

const mtpeTemplate = {
  id: "tmpl_mtpe",
  name: "MTPE",
  description: "",
  revision: 2,
  head: "ai_translate",
  steps: [
    { id: "pe", step: "post_edit", assignment: { mode: "at_apply" } },
    {
      id: "pr",
      step: "proofread",
      assignment: { mode: "at_apply" },
      differentReviewer: "all_earlier",
    },
  ],
  archivedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const tepTemplate = {
  ...mtpeTemplate,
  id: "tmpl_tep",
  name: "TEP",
  head: "none",
  steps: [
    {
      id: "pr",
      step: "proofread",
      assignment: { mode: "direct", workosUserId: "user_omar" },
      differentReviewer: "all_earlier",
    },
  ],
};

function renderDialog({
  projectId = "project_website",
  onOpenChange = vi.fn(),
  onCreated = vi.fn(),
  defaultJobTemplateId,
  branch,
  projectDueAt,
}: {
  projectId?: string;
  projectDueAt?: string;
  onOpenChange?: (open: boolean) => void;
  onCreated?: () => void;
  defaultJobTemplateId?: string;
  branch?: string;
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WorkspaceNewJobDialog
          open
          onOpenChange={onOpenChange}
          organizationSlug="acme"
          projectId={projectId}
          sourceLocale="en-US"
          targetLocales={["fr-FR", "de-DE"]}
          defaultJobTemplateId={defaultJobTemplateId}
          branch={branch}
          projectDueAt={projectDueAt}
          onCreated={onCreated}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("WorkspaceNewJobDialog", () => {
  beforeEach(() => {
    apiMocks.nativeFilesGet.mockResolvedValue({ files: nativeFiles });
    apiMocks.nativeMembersList.mockResolvedValue({ members: nativeMembers });
    apiMocks.teamsList.mockResolvedValue({ teams: [] });
    apiMocks.jobTemplatesGet.mockResolvedValue({ jobTemplates: [mtpeTemplate, tepTemplate] });
    apiMocks.jobTemplateApplyPost.mockImplementation(
      async (
        _organizationSlug: string,
        _templateId: string,
        json: { sourceFileIds: string[]; targetLocales: string[]; after?: string },
        options: { dryRun?: boolean } = {},
      ) => {
        const dryRun = options.dryRun === true;
        const chains = json.sourceFileIds.flatMap((sourceFileId) =>
          json.targetLocales.map((targetLocale) => ({
            chainId: `chain_${sourceFileId}_${targetLocale}`,
            sourceFileId,
            targetLocale,
            jobs: [
              {
                id: `job_${sourceFileId}_${targetLocale}_pr`,
                stepId: "pr",
                kind: "proofread",
                status: dryRun ? "planned" : "queued",
                after: json.after ?? null,
              },
            ],
          })),
        );
        return { application: { chains, jobCount: chains.length } };
      },
    );
    let nativeJobNumber = 0;
    apiMocks.nativeJobsPost.mockImplementation(async () => {
      nativeJobNumber += 1;
      return jsonResponse({ job: { id: `job_native_${nativeJobNumber}` } }, 201);
    });
    apiMocks.nativeFileProgress.mockResolvedValue({
      files: [
        fileProgress("marketing/home.json", 12, 12),
        fileProgress("marketing/pricing.json", 30, 10),
        fileProgress("marketing/campaigns/spring.json", 8, 0),
      ],
    });
    apiMocks.providerFilesGet.mockResolvedValue({ files: providerFiles });
    apiMocks.providerMembersGet.mockResolvedValue({ members: providerMembers });
    apiMocks.providerJobsPost.mockResolvedValue({
      jobs: [{ id: "job_crowdin_fr" }, { id: "job_crowdin_de" }],
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders the native composer with compact property chips", async () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: "New job" })).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
    expect(screen.queryByLabelText("Source language")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Target languages:/ })).toHaveTextContent(
      "All 2 languages",
    );
    // A translation goes to the agent unless people are picked.
    expect(screen.getByRole("button", { name: /^Assignees:/ })).toHaveTextContent(
      "Hyperlocalise agent",
    );
    expect(screen.getByRole("button", { name: /^Job type:/ })).toHaveTextContent("Translation");
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create job" })).toBeDisabled();

    expect(await screen.findByRole("group", { name: "Files" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "marketing/home.json" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse marketing" })).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "marketing/campaigns/spring.json" }),
    ).not.toBeInTheDocument();
  });

  it("estimates a job before it is created", async () => {
    const user = userEvent.setup();
    apiMocks.estimatePost.mockImplementation(async () =>
      jsonResponse({
        estimate: jobCostEstimate({
          languages: [
            { locale: "fr-FR", characters: 2_700, words: 450, costUsd: 0.75 },
            { locale: "de-DE", characters: 2_700, words: 450, costUsd: 0.75 },
          ],
          basis: ["engine_price"],
          amounts: { costUsd: 1.5, leftUsd: 14.3, grantedUsd: 50 },
        }),
      }),
    );
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Launch");
    // Nothing to estimate until a file is chosen.
    expect(apiMocks.estimatePost).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(await screen.findByRole("combobox", { name: /Model for this job/ }));
    await user.click(await screen.findByRole("option", { name: "Lara" }));

    expect(await screen.findByRole("button", { name: "about $1.50" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "about $1.50" }));
    expect(screen.getByText(/900 words \(5,400 characters\)/)).toBeInTheDocument();
    // The closed picker stays mounted but hidden, and its note names both engines.
    const shownThinkNotes = () =>
      screen
        .queryAllByText(/costs more per character/)
        .filter((note) => note.closest("[hidden]") === null);
    await waitFor(() => expect(shownThinkNotes()).toHaveLength(0));
    const partsAsked = () => apiMocks.estimatePost.mock.calls.at(-1)![0].json.parts;
    await waitFor(() => expect(partsAsked()[0].model.id).toBe("lara"));
    const [part, ...otherParts] = partsAsked();
    expect(otherParts).toHaveLength(0);
    expect(part.jobs).toHaveLength(1);

    // Lara Think is priced on its own.
    await user.click(screen.getByRole("combobox", { name: /Model for this job/ }));
    await user.click(await screen.findByRole("option", { name: "Lara Think" }));
    await waitFor(() => expect(partsAsked()[0].model.id).toBe("lara-think-low"));
    await waitFor(() => expect(shownThinkNotes()).toHaveLength(1));
    await user.click(screen.getByRole("combobox", { name: /Model for this job/ }));
    await user.click(await screen.findByRole("option", { name: "Lara" }));

    await user.click(screen.getByRole("button", { name: "Create job" }));
    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(1));
    const created = apiMocks.nativeJobsPost.mock.calls[0]![0].json;
    expect(created.model).toEqual({ source: "managed", provider: "lara", id: "lara" });
    // The estimate is for exactly the job that gets created.
    expect(part.jobs[0].fileInput).toEqual(created.fileInput);
  });

  it("exposes locale and file membership to assistive technologies", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: /^Target languages:/ }));
    const localeList = await screen.findByRole("listbox", { name: "Target languages" });
    expect(localeList).toHaveAttribute("aria-multiselectable", "true");
    expect(screen.getByRole("option", { name: /French \(France\)/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("option", { name: /German \(Germany\)/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(screen.getByRole("option", { name: /French \(France\)/ }));
    expect(screen.getByRole("option", { name: /French \(France\)/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("option", { name: /German \(Germany\)/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: /^Target languages:/ }));
    expect(screen.getByRole("option", { name: /French \(France\)/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("option", { name: /German \(Germany\)/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{Escape}");

    const files = await screen.findByRole("group", { name: "Files" });
    const homeFile = within(files).getByRole("checkbox", { name: "marketing/home.json" });
    const pricingFile = within(files).getByRole("checkbox", { name: "marketing/pricing.json" });
    const marketingFolder = screen.getByRole("checkbox", { name: "Select all files in marketing" });
    expect(homeFile).not.toBeChecked();
    expect(pricingFile).not.toBeChecked();
    expect(marketingFolder).not.toBeChecked();

    await user.click(homeFile);
    expect(homeFile).toBeChecked();
    expect(pricingFile).not.toBeChecked();
    expect(marketingFolder).toHaveProperty("indeterminate", true);
  });

  it("selects a folder, collapses nested files, and filters the tree by search", async () => {
    const user = userEvent.setup();
    renderDialog();

    const files = await screen.findByRole("group", { name: "Files" });
    expect(
      within(files).queryByRole("checkbox", { name: "marketing/campaigns/spring.json" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand campaigns" }));
    const springFile = await screen.findByRole("checkbox", {
      name: "marketing/campaigns/spring.json",
    });
    expect(springFile).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select all files in marketing" }));
    expect(within(files).getByRole("checkbox", { name: "marketing/home.json" })).toBeChecked();
    expect(within(files).getByRole("checkbox", { name: "marketing/pricing.json" })).toBeChecked();
    expect(springFile).toBeChecked();
    expect(screen.getByText("3 of 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Collapse marketing" }));
    expect(screen.queryByRole("checkbox", { name: "marketing/home.json" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand marketing" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand marketing" }));
    await user.click(screen.getByRole("button", { name: "Search files…" }));
    await user.type(screen.getByRole("searchbox", { name: "Search files…" }), "pricing");
    expect(screen.getByRole("checkbox", { name: "marketing/pricing.json" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "marketing/home.json" })).not.toBeInTheDocument();
  });

  it("selects every file in a folder even when search hides some of them", async () => {
    const user = userEvent.setup();
    renderDialog();

    await screen.findByRole("group", { name: "Files" });
    await user.click(screen.getByRole("button", { name: "Search files…" }));
    await user.type(screen.getByRole("searchbox", { name: "Search files…" }), "pricing");
    const marketingFolder = screen.getByRole("checkbox", { name: "Select all files in marketing" });
    const pricingFile = screen.getByRole("checkbox", { name: "marketing/pricing.json" });

    await user.click(pricingFile);
    expect(pricingFile).toBeChecked();
    expect(marketingFolder).not.toBeChecked();
    expect(marketingFolder).toHaveProperty("indeterminate", true);
    expect(screen.getByText("1 of 3")).toBeInTheDocument();

    await user.click(marketingFolder);
    expect(pricingFile).toBeChecked();
    expect(marketingFolder).toBeChecked();
    expect(screen.getByText("3 of 3")).toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Search files…" }));
    expect(screen.getByRole("checkbox", { name: "marketing/home.json" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "marketing/pricing.json" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select all files in marketing" })).toBeChecked();
  });

  it("exposes the native assignee selection when the picker is reopened", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    const assigneeList = await screen.findByRole("listbox", { name: "Assignees" });
    expect(assigneeList).toHaveAttribute("aria-multiselectable", "true");
    const mina = await screen.findByRole("option", { name: /Mina Chen/ });
    expect(mina).toHaveAttribute("aria-checked", "false");

    await user.click(mina);
    expect(mina).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: /^Assignees:/ })).toHaveTextContent("Mina Chen");

    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    expect(await screen.findByRole("option", { name: /Mina Chen/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("says members failed to load even though a translation still offers the agent", async () => {
    const user = userEvent.setup();
    apiMocks.nativeMembersList.mockRejectedValue(new Error("boom"));
    renderDialog();

    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    expect(await screen.findByRole("option", { name: /Hyperlocalise agent/ })).toBeInTheDocument();
    // The load error's own message, as go-svc gave it.
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
  });

  it("exposes Crowdin assignee multi-select state when the picker is reopened", async () => {
    const user = userEvent.setup();
    renderDialog({
      projectId: encodeProviderProjectId({
        providerKind: "crowdin",
        externalProjectId: "902807",
      }),
    });

    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    const assigneeList = await screen.findByRole("listbox", { name: "Assignees" });
    expect(assigneeList).toHaveAttribute("aria-multiselectable", "true");
    const mina = await screen.findByRole("option", { name: /Mina Chen/ });
    expect(mina).toHaveAttribute("aria-checked", "false");

    await user.click(mina);
    expect(mina).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    expect(await screen.findByRole("option", { name: /Mina Chen/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("asks to shorten a context over the limit", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    expect(screen.getByRole("button", { name: "Create job" })).toBeEnabled();

    await user.click(screen.getByLabelText("Description"));
    await user.paste("a".repeat(20_001));

    expect(screen.getByText("Shorten the context to 20,000 characters")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create job" })).toBeDisabled();
  });

  it("creates a native job from the composer", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onCreated = vi.fn();
    renderDialog({ onOpenChange, onCreated });

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.type(screen.getByLabelText("Description"), "Ship JP and KO first.");
    await user.click(screen.getByRole("button", { name: /^Job type:/ }));
    const taskTypeList = await screen.findByRole("listbox");
    await user.click(within(taskTypeList).getByRole("option", { name: /^Proofread/ }));
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(1));
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0]).toMatchObject({
      param: { organizationSlug: "acme", projectId: "project_website" },
      json: {
        type: "file",
        title: "Release notes",
        kind: "proofread",
        description: "Ship JP and KO first.",
        fileInput: {
          sourceFileId: "file_home_json",
          fileFormat: "json",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
        },
      },
    });
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("carries on after a file fails and keeps only that file selected", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onCreated = vi.fn();
    apiMocks.nativeJobsPost
      .mockResolvedValueOnce(jsonResponse({ job: { id: "job_home" } }, 201))
      .mockResolvedValueOnce(jsonResponse({ error: "boom", message: "The file is locked." }, 409));
    renderDialog({ onOpenChange, onCreated });

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Couldn't create every job: 1 of 2 created");
    expect(notice).toHaveTextContent("1 file without a job is still selected.");
    expect(onCreated).toHaveBeenCalledWith(["job_home"]);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "marketing/home.json" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "marketing/pricing.json" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Create job" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(
      apiMocks.nativeJobsPost.mock.calls.map(([request]) => request.json.fileInput.sourceFileId),
    ).toEqual(["file_home_json", "file_pricing_json", "file_pricing_json"]);
  });

  it("stops after the file in progress and stays open meanwhile", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    let finishFirst: (response: Response) => void = () => {};
    apiMocks.nativeJobsPost.mockImplementationOnce(
      () => new Promise<Response>((resolve) => (finishFirst = resolve)),
    );
    renderDialog({ onOpenChange });

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));
    await user.click(await screen.findByRole("button", { name: "Stop" }));
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    finishFirst(jsonResponse({ job: { id: "job_home" } }, 201));

    await waitFor(() =>
      expect(
        screen.getByText("Stopped. 1 of 2 jobs created. 1 file without a job is still selected."),
      ).toBeVisible(),
    );
    expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(1);
  });

  it("renders Crowdin task type and description in the composer", async () => {
    const user = userEvent.setup();
    renderDialog({
      projectId: encodeProviderProjectId({
        providerKind: "crowdin",
        externalProjectId: "902807",
      }),
    });

    expect(screen.getByRole("button", { name: /^Job type:/ })).toHaveTextContent("Translation");
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Assignees:/ })).toHaveTextContent("Assign people");
    expect(screen.queryByLabelText("Source language")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Job type:/ }));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: /^Proofread/ }));
    expect(screen.getByRole("button", { name: /^Job type:/ })).toHaveTextContent("Proofread");
  });

  it("creates Crowdin jobs with selected files, locales, and description", async () => {
    const user = userEvent.setup();
    renderDialog({
      projectId: encodeProviderProjectId({
        providerKind: "crowdin",
        externalProjectId: "902807",
      }),
    });

    await user.type(screen.getByLabelText("Title"), "Homepage");
    await user.type(screen.getByLabelText("Description"), "Ship the homepage first.");
    await user.click(await screen.findByRole("checkbox", { name: "locales/home.json" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(apiMocks.providerJobsPost).toHaveBeenCalledTimes(1));
    expect(apiMocks.providerJobsPost).toHaveBeenCalledWith("acme", "ext:crowdin:902807", {
      title: "Homepage",
      targetLocales: ["fr-FR", "de-DE"],
      fileIds: ["crowdin_file_home"],
      kind: "translation",
      description: "Ship the homepage first.",
    });
  });

  it("says so when Crowdin made only some of the jobs", async () => {
    apiMocks.providerJobsPost.mockRejectedValue(
      new GoSvcClientError({
        code: "provider_task_create_partial",
        message: "Created 1 of 2 jobs, then failed: boom",
        status: 207,
        details: { createdCount: 1, jobs: [{ id: "job_crowdin_fr" }] },
      }),
    );
    const user = userEvent.setup();
    renderDialog({ projectId: "ext:crowdin:902807" });

    await user.type(screen.getByLabelText("Title"), "Homepage");
    await user.click(await screen.findByRole("checkbox", { name: "locales/home.json" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("1 job created before the error");
    expect(apiMocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("shows string counts and flags files that already have an open job", async () => {
    apiMocks.nativeFilesGet.mockResolvedValue({
      files: [
        createProjectFileRecord({
          latestJob: {
            id: "job_open",
            status: "waiting_for_review",
            createdAt: "2026-12-01T00:00:00.000Z",
            type: "file",
          },
        }),
        createProjectFileRecord({
          sourcePath: "marketing/pricing.json",
          storedFileId: "file_pricing_json",
          filename: "pricing.json",
          latestJob: null,
        }),
      ],
    });
    const user = userEvent.setup();
    renderDialog();

    const home = await screen.findByRole("checkbox", { name: "marketing/home.json" });
    const homeRow = home.closest("label")!;
    await waitFor(() => expect(homeRow).toHaveTextContent("12 strings"));
    expect(homeRow).toHaveTextContent("In a job");

    await user.click(home);
    await user.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    expect(screen.getByText("1 file is already in an open job.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Leave them out" }));
    expect(home).not.toBeChecked();
    expect(screen.queryByText("1 file is already in an open job.")).not.toBeInTheDocument();
  });

  it("flags a file whose open job is not its latest job, such as one on some of its strings", async () => {
    apiMocks.nativeFilesGet.mockResolvedValue({
      files: [
        createProjectFileRecord({ latestJob: null, inOpenJob: true }),
        createProjectFileRecord({
          sourcePath: "marketing/pricing.json",
          storedFileId: "file_pricing_json",
          filename: "pricing.json",
          latestJob: null,
          inOpenJob: false,
        }),
      ],
    });
    renderDialog();

    const home = await screen.findByRole("checkbox", { name: "marketing/home.json" });
    expect(home.closest("label")).toHaveTextContent("In a job");
    const pricing = screen.getByRole("checkbox", { name: "marketing/pricing.json" });
    expect(pricing.closest("label")).not.toHaveTextContent("In a job");
  });

  it("sends an explicit model only for the agent translation", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(await screen.findByRole("combobox", { name: /Model for this job/ }));
    await user.click(await screen.findByRole("option", { name: "GPT-6 Astra" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));
    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalled());
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0].json).toMatchObject({
      assignToAgent: true,
      model: { source: "managed", provider: "openai", id: "gpt-6-astra" },
    });
  });

  it("creates one key job of the untranslated strings with a proofread step after it", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    await user.click(screen.getByRole("button", { name: /^Strings:/ }));
    await user.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: /Untranslated only/,
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));

    // home.json is fully translated, so only pricing.json is left.
    await waitFor(() =>
      expect(screen.getByText("2 jobs · at least 20 strings")).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(2));
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0].json).toMatchObject({
      type: "keys",
      kind: "translation",
      assignToAgent: true,
      keysInput: {
        sourceFileIds: ["file_pricing_json"],
        needing: "translation",
        targetLocales: ["fr-FR", "de-DE"],
      },
    });
    expect(apiMocks.nativeJobsPost.mock.calls[1]?.[0].json).toMatchObject({
      type: "keys",
      kind: "proofread",
      afterJobId: "job_native_1",
      ownerWorkosUserId: "user_omar",
      keysInput: { sourceFileIds: ["file_pricing_json"], needing: "approval" },
    });
  });

  it("says how many strings were left out because an open task has them", async () => {
    apiMocks.nativeJobsPost.mockImplementation(async () =>
      jsonResponse({ job: { id: "job_native_1" }, skippedStringCount: 2 }, 201),
    );
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "New strings");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/pricing.json" }));
    await user.click(screen.getByRole("button", { name: /^Strings:/ }));
    await user.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: /Untranslated only/,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() =>
      expect(apiMocks.toastInfo).toHaveBeenCalledWith(
        "2 strings were left out: they are already in open jobs.",
      ),
    );
  });

  it("refuses a proofreader who also translates the files, before making anything", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Spring");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The proofreader also translates these files",
    );
    expect(screen.getByRole("button", { name: "Create job" })).toBeDisabled();
    expect(apiMocks.nativeJobsPost).not.toHaveBeenCalled();

    // Someone else may proofread, and the server is told to keep it that way.
    await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await user.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await user.click(screen.getByRole("button", { name: "Create job" }));
    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(2));
    expect(apiMocks.nativeJobsPost.mock.calls[1]?.[0].json).toMatchObject({
      kind: "proofread",
      afterJobId: "job_native_1",
      ownerWorkosUserId: "user_mina",
      differentReviewer: true,
    });
  });

  it("lets an assignee who gets no file proofread", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Spring");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await user.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
    await user.keyboard("{Escape}");
    // One file goes to the first of two people, so only Mina translates.
    await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await user.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The proofreader also translates these files",
    );
    expect(screen.getByRole("button", { name: "Create job" })).toBeDisabled();
    expect(apiMocks.nativeJobsPost).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
    await user.click(screen.getByRole("button", { name: "Create job" }));
    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(2));
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0].json).toMatchObject({
      ownerWorkosUserId: "user_mina",
    });
    expect(apiMocks.nativeJobsPost.mock.calls[1]?.[0].json).toMatchObject({
      kind: "proofread",
      ownerWorkosUserId: "user_omar",
      differentReviewer: true,
    });
  });

  it("splits files between assignees by string count", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Title"), "Spring");
    await user.click(
      await screen.findByRole("checkbox", { name: "Select all files in marketing" }),
    );
    await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
    await user.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "Split: Split by files" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("3 jobs · 50 strings")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(3));
    const owners = Object.fromEntries(
      apiMocks.nativeJobsPost.mock.calls.map((call) => [
        call[0].json.fileInput.sourceFileId,
        call[0].json.ownerWorkosUserId,
      ]),
    );
    expect(owners).toEqual({
      file_pricing_json: "user_mina",
      file_home_json: "user_omar",
      file_spring_json: "user_omar",
    });
    // Picking people takes the translation from the agent: they translate it themselves.
    for (const call of apiMocks.nativeJobsPost.mock.calls) {
      expect(call[0].json.assignToAgent).toBe(false);
    }
  });

  describe("split by words", () => {
    async function pickSplit(user: ReturnType<typeof userEvent.setup>) {
      await user.type(screen.getByLabelText("Title"), "Handbook");
      await user.click(await screen.findByRole("checkbox", { name: "marketing/pricing.json" }));
      expect(screen.queryByRole("button", { name: /^Split:/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /^Assignees:/ }));
      await user.click(await screen.findByRole("option", { name: /Mina Chen/ }));
      await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: /^Split:/ }));
      await user.click(await screen.findByRole("option", { name: /^Split by words/ }));
    }

    it("splits one file between the picked people in one request", async () => {
      apiMocks.createSplit.mockResolvedValue({
        jobs: [{ id: "job_a" }, { id: "job_a_review" }, { id: "job_b" }, { id: "job_b_review" }],
        skippedStringCount: 3,
      });
      const user = userEvent.setup();
      const onCreated = vi.fn();
      renderDialog({ onCreated, branch: "release" });
      await pickSplit(user);
      expect(screen.getByRole("button", { name: "Split: Split by words" })).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("2 jobs · 30 strings")).toBeInTheDocument());
      await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
      await user.click(await screen.findByRole("option", { name: /^Then proofread/ }));
      await waitFor(() => expect(screen.getByText("4 jobs · 30 strings")).toBeInTheDocument());
      await user.click(screen.getByRole("button", { name: "Create job" }));

      await waitFor(() =>
        expect(apiMocks.createSplit).toHaveBeenCalledWith("acme", "project_website", {
          kind: "translation",
          title: "Handbook",
          fileIds: ["file_pricing_json"],
          targetLocales: ["fr-FR", "de-DE"],
          scope: "all",
          assigneeUserIds: ["id_mina", "id_omar"],
          reviewStep: true,
          branch: "release",
        }),
      );
      await waitFor(() =>
        expect(onCreated).toHaveBeenCalledWith(["job_a", "job_a_review", "job_b", "job_b_review"]),
      );
      expect(apiMocks.toastInfo).toHaveBeenCalledWith(
        "3 strings were left out: they are already in open jobs.",
      );
      expect(apiMocks.nativeJobsPost).not.toHaveBeenCalled();
    });

    it("refuses a proofreader who translates a part", async () => {
      const user = userEvent.setup();
      renderDialog();
      await pickSplit(user);
      await user.click(screen.getByRole("button", { name: /^Proofreader:/ }));
      await user.click(await screen.findByRole("option", { name: /Omar Haddad/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The proofreader also translates these files",
      );
      expect(screen.getByRole("button", { name: "Create job" })).toBeDisabled();
      expect(apiMocks.createSplit).not.toHaveBeenCalled();
    });

    it("stays open and says why when the split is refused", async () => {
      apiMocks.createSplit.mockRejectedValue(
        new GoSvcClientError({
          code: "strings_in_active_task",
          message: "Some strings are in an open job",
          status: 409,
          details: null,
        }),
      );
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      renderDialog({ onOpenChange });
      await pickSplit(user);
      await user.click(screen.getByRole("button", { name: "Create job" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create the job");
      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });

  it("applies an AI-first job template instead of making the dialog's own job", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    renderDialog({ onCreated });

    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await user.click(await screen.findByRole("button", { name: /^Job template:/ }));
    await user.click(await screen.findByRole("option", { name: "MTPE" }));

    expect(screen.getByRole("combobox", { name: "Who does Post-edit" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Who does Proofread" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Proofread step" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("status", { name: "Preview" })).toHaveTextContent(
        "1 file × 2 languages → 2 chains, 2 jobs",
      ),
    );
    expect(apiMocks.jobTemplateApplyPost.mock.calls[0]?.slice(0, 2)).toEqual(["acme", "tmpl_mtpe"]);
    expect(apiMocks.jobTemplateApplyPost.mock.calls[0]?.[3]).toMatchObject({ dryRun: true });

    // No title is needed: the template makes the AI job itself.
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(apiMocks.nativeJobsPost).not.toHaveBeenCalled();
    const applyCall = apiMocks.jobTemplateApplyPost.mock.calls.find(
      (call) => call[3]?.dryRun !== true,
    );
    expect(applyCall?.slice(0, 3)).toEqual([
      "acme",
      "tmpl_mtpe",
      {
        projectId: "project_website",
        sourceFileIds: ["file_home_json"],
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
        steps: {
          pe: { assignment: { mode: "unassigned" } },
          pr: { assignment: { mode: "unassigned" } },
        },
        revision: 2,
      },
    ]);
    expect(applyCall?.[3]).toEqual({
      idempotencyKey: expect.stringMatching(/^create-job:/),
    });
  });

  it("makes every job for the branch it was opened on", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    renderDialog({ onCreated, defaultJobTemplateId: "tmpl_tep", branch: "release" });

    await user.type(screen.getByLabelText("Title"), "Homepage");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Job template:/ })).toHaveTextContent("TEP"),
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(apiMocks.nativeFilesGet).toHaveBeenCalledWith("acme", "project_website", {
      limit: 500,
      branch: "release",
    });
    expect(apiMocks.nativeFileProgress).toHaveBeenCalledWith("acme", "project_website", "fr-FR", {
      branch: "release",
    });
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0].json.fileInput).toMatchObject({
      branch: "release",
    });
    // The dry-run preview and the apply itself.
    const applied = apiMocks.jobTemplateApplyPost.mock.calls.map((call) => call[2]?.branch);
    expect(new Set(applied)).toEqual(new Set(["release"]));
  });

  it("picks the strings of a key job on the branch it was opened on", async () => {
    const user = userEvent.setup();
    renderDialog({ branch: "release" });

    await user.type(screen.getByLabelText("Title"), "Release notes");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/pricing.json" }));
    await user.click(screen.getByRole("button", { name: /^Strings:/ }));
    await user.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: /Untranslated only/,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(1));
    expect(apiMocks.nativeJobsPost.mock.calls[0]?.[0].json.keysInput).toMatchObject({
      sourceFileIds: ["file_pricing_json"],
      branch: "release",
    });
  });

  it("preselects the project's default template and chains it after the new job", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    renderDialog({ onCreated, defaultJobTemplateId: "tmpl_tep" });

    await user.type(screen.getByLabelText("Title"), "Homepage");
    await user.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Job template:/ })).toHaveTextContent("TEP"),
    );
    await waitFor(() => expect(screen.getByText(/3 jobs/)).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(apiMocks.nativeJobsPost).toHaveBeenCalledTimes(1);
    const applyCall = apiMocks.jobTemplateApplyPost.mock.calls.find(
      (call) => call[3]?.dryRun !== true,
    );
    expect(applyCall?.[2]).toEqual({
      projectId: "project_website",
      sourceFileIds: ["file_home_json"],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      after: "job_native_1",
      revision: 2,
    });
  });

  it("starts with the project's due date only while that is ahead", async () => {
    const year = new Date().getFullYear() + 1;
    const { unmount } = renderDialog({ projectDueAt: `${year}-03-15T12:00:00.000Z` });
    expect(
      await screen.findByRole("button", { name: `Due date Due Mar 15, ${year}` }),
    ).toBeInTheDocument();
    unmount();

    renderDialog({ projectDueAt: "2020-03-15T12:00:00.000Z" });
    expect(await screen.findByRole("button", { name: "Due date" })).toBeInTheDocument();
  });
});
