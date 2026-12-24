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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectFileRecord } from "./project-files.fixture";
import { CreateTranslationJobDialog } from "./create-translation-job-dialog";

const apiMocks = vi.hoisted(() => ({
  jobsPost: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  contentEditorBehavior: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { contentEditorBehavior: apiMocks.contentEditorBehavior } },
  }),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              jobs: { $post: apiMocks.jobsPost },
            },
          },
        },
      },
    },
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: apiMocks.toastSuccess,
    error: apiMocks.toastError,
  },
}));

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function dialogTree(
  queryClient: QueryClient,
  {
    open = true,
    targetLocales = ["fr-FR", "de-DE"],
    branch,
  }: { open?: boolean; targetLocales?: string[]; branch?: string } = {},
) {
  return (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <CreateTranslationJobDialog
          open={open}
          onOpenChange={() => undefined}
          organizationSlug="acme"
          projectId="project_1"
          file={createProjectFileRecord()}
          sourceLocale="en-US"
          targetLocales={targetLocales}
          branch={branch}
        />
      </IntlProvider>
    </QueryClientProvider>
  );
}

function renderDialog() {
  return render(dialogTree(createQueryClient()));
}

/** Opens a property such as "Languages", ticks or unticks these rows, and closes its list. */
async function toggle(property: string, names: string[]) {
  await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${property}:`) }));
  for (const name of names) await userEvent.click(await screen.findByRole("option", { name }));
  await userEvent.keyboard("{Escape}");
}

async function choosePretranslation(name: string) {
  await userEvent.click(screen.getByRole("combobox", { name: "Pre-translation" }));
  await userEvent.click(await screen.findByRole("option", { name }));
}

const submit = () => userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

const AI_FILL = /Strings without a memory match go to AI/;

describe("CreateTranslationJobDialog", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reuses translation memory by default so the project's pre-translation settings apply", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();

    expect(screen.getByRole("combobox", { name: "Pre-translation" })).toHaveTextContent(
      "Project settings",
    );

    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            ignoreTranslationMemory: false,
            targetLocales: ["fr-FR", "de-DE"],
          }),
        },
      }),
    );
    expect(apiMocks.jobsPost.mock.calls[0]?.[0]?.json?.fileInput?.branch).toBeUndefined();
  });

  it("sends only the pre-translation settings changed for this job", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );
    apiMocks.contentEditorBehavior.mockResolvedValue({
      pretranslation: {
        memoryThreshold: 90,
        confirmExactMatches: true,
        lockExactMatches: false,
        aiFill: true,
        strictTerminology: false,
      },
    });

    renderDialog();

    await choosePretranslation("Change for this job");
    const aiFill = await screen.findByRole("checkbox", { name: AI_FILL });
    expect(apiMocks.contentEditorBehavior).toHaveBeenCalledWith("acme", "project_1");
    expect(aiFill).toBeChecked();
    await userEvent.click(aiFill);
    await submit();

    expect(apiMocks.jobsPost.mock.calls[0]?.[0]?.json?.fileInput?.pretranslation).toEqual({
      aiFill: false,
    });
  });

  it("hides confirming and locking exact matches from people who cannot manage the project", async () => {
    apiMocks.contentEditorBehavior.mockResolvedValue({
      canManage: false,
      pretranslation: {
        memoryThreshold: 100,
        confirmExactMatches: false,
        lockExactMatches: false,
        aiFill: true,
        strictTerminology: false,
      },
    });

    renderDialog();

    await choosePretranslation("Change for this job");
    expect(await screen.findByRole("checkbox", { name: AI_FILL })).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /Save 100% memory matches as approved/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /Lock the strings that are confirmed/ }),
    ).not.toBeInTheDocument();
  });

  it("leaves pre-translation to the project unless the user changes it", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();
    await submit();

    expect(apiMocks.contentEditorBehavior).not.toHaveBeenCalled();
    expect(apiMocks.jobsPost.mock.calls[0]?.[0]?.json?.fileInput?.pretranslation).toBeUndefined();
  });

  it("sends the selected version branch so the job binds that file", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    render(dialogTree(createQueryClient(), { branch: "feature-checkout" }));
    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            branch: "feature-checkout",
          }),
        },
      }),
    );
  });

  it("drops the per-job pre-translation override when the force option is turned on", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );
    apiMocks.contentEditorBehavior.mockResolvedValue({
      pretranslation: {
        memoryThreshold: 90,
        confirmExactMatches: true,
        lockExactMatches: false,
        aiFill: true,
        strictTerminology: false,
      },
    });

    renderDialog();

    await choosePretranslation("Change for this job");
    await userEvent.click(await screen.findByRole("checkbox", { name: AI_FILL }));
    await choosePretranslation("Skip it");

    expect(screen.queryByRole("checkbox", { name: AI_FILL })).not.toBeInTheDocument();

    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            ignoreTranslationMemory: true,
          }),
        },
      }),
    );
    expect(apiMocks.jobsPost.mock.calls[0]?.[0]?.json?.fileInput?.pretranslation).toBeUndefined();
  });

  it("lets the user narrow the selected target locales", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();

    const locales = screen.getByRole("button", { name: /^Target locales:/ });
    expect(locales).toHaveTextContent("All 2 locales");
    await userEvent.click(locales);
    await userEvent.click(await screen.findByRole("option", { name: "Clear" }));
    expect(screen.getByText("Choose at least one target locale.")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("option", { name: "French (France) fr-FR" }));
    await userEvent.keyboard("{Escape}");
    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            targetLocales: ["fr-FR"],
          }),
        },
      }),
    );
  });

  it("keeps the chosen target locales when its parent re-renders", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );
    const queryClient = createQueryClient();
    const targetLocales = ["fr-FR", "de-DE"];
    const view = render(dialogTree(queryClient, { targetLocales }));

    await toggle("Target locales", ["German (Germany) de-DE"]);
    view.rerender(dialogTree(queryClient, { targetLocales }));

    expect(
      screen.getByRole("button", { name: "Target locales: French (France)" }),
    ).toBeInTheDocument();

    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            targetLocales: ["fr-FR"],
          }),
        },
      }),
    );
  });

  it("resets to the current target locales when reopened", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );
    const queryClient = createQueryClient();
    const view = render(dialogTree(queryClient, { targetLocales: ["vi", "fr-FR"] }));

    await toggle("Target locales", ["Vietnamese vi"]);
    view.rerender(dialogTree(queryClient, { open: false, targetLocales: ["vi", "fr-FR"] }));
    view.rerender(dialogTree(queryClient, { targetLocales: ["de-DE"] }));

    expect(
      screen.getByRole("button", { name: "Target locales: German (Germany)" }),
    ).toBeInTheDocument();

    await submit();

    expect(apiMocks.jobsPost).toHaveBeenCalledWith(
      expect.objectContaining({
        json: {
          type: "file",
          assignToAgent: true,
          fileInput: expect.objectContaining({
            targetLocales: ["de-DE"],
          }),
        },
      }),
    );
  });

  it("stays open and says why when the job can't be made", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ error: "forbidden", message: "Ask a manager." }), {
        status: 403,
      }),
    );

    renderDialog();
    await submit();

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Couldn't create the translation job");
    expect(notice).toHaveTextContent("Ask a manager.");
    expect(apiMocks.toastError).not.toHaveBeenCalled();
  });

  it("only offers to close when the project has no target locales", () => {
    render(dialogTree(createQueryClient(), { targetLocales: [] }));

    expect(screen.getByText(/Add target locales in project settings/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Translate with agent" })).not.toBeInTheDocument();
  });
});
