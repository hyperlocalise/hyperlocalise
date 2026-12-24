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

describe("CreateTranslationJobDialog", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reuses translation memory by default so the project's pre-translation settings apply", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();

    expect(
      screen.getByRole("checkbox", { name: /Force translate untranslated strings/i }),
    ).not.toBeChecked();

    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

    await userEvent.click(
      screen.getByRole("checkbox", { name: /Change pre-translation for this job/i }),
    );
    const aiFill = await screen.findByRole("switch", { name: /Translate the rest with AI/i });
    expect(apiMocks.contentEditorBehavior).toHaveBeenCalledWith("acme", "project_1");
    expect(aiFill).toBeChecked();
    await userEvent.click(aiFill);
    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

    await userEvent.click(
      screen.getByRole("checkbox", { name: /Change pre-translation for this job/i }),
    );
    expect(
      await screen.findByRole("switch", { name: /Translate the rest with AI/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: /Confirm exact matches/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: /Lock confirmed exact matches/i }),
    ).not.toBeInTheDocument();
  });

  it("leaves pre-translation to the project unless the user changes it", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

    expect(apiMocks.contentEditorBehavior).not.toHaveBeenCalled();
    expect(apiMocks.jobsPost.mock.calls[0]?.[0]?.json?.fileInput?.pretranslation).toBeUndefined();
  });

  it("sends the selected version branch so the job binds that file", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    render(dialogTree(createQueryClient(), { branch: "feature-checkout" }));
    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

    const override = screen.getByRole("checkbox", { name: /Change pre-translation for this job/i });
    await userEvent.click(override);
    await userEvent.click(
      await screen.findByRole("switch", { name: /Translate the rest with AI/i }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Force translate untranslated strings/i }),
    );

    expect(override).not.toBeChecked();
    expect(override).toHaveAttribute("data-disabled");
    expect(
      screen.queryByRole("switch", { name: /Translate the rest with AI/i }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

  it("lets the user search and narrow the selected target locales", async () => {
    apiMocks.jobsPost.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1" } }), { status: 200 }),
    );

    renderDialog();

    expect(screen.getByText("French (France)")).toBeInTheDocument();
    expect(screen.getByText("German (Germany)")).toBeInTheDocument();
    expect(screen.getByText("🇫🇷")).toBeInTheDocument();
    expect(screen.getByText("🇩🇪")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: "Translate with agent" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Select all" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));

    const localeSearch = screen.getByPlaceholderText("Search locales…");
    await userEvent.click(localeSearch);
    await userEvent.type(localeSearch, "french");
    await userEvent.click(await screen.findByRole("option", { name: /French \(France\)/i }));
    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

    await userEvent.click(screen.getByRole("button", { name: "Remove de-DE" }));
    view.rerender(dialogTree(queryClient, { targetLocales }));

    expect(screen.queryByText("de-DE")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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

    await userEvent.click(screen.getByRole("button", { name: "Remove vi" }));
    view.rerender(dialogTree(queryClient, { open: false, targetLocales: ["vi", "fr-FR"] }));
    view.rerender(dialogTree(queryClient, { targetLocales: ["de-DE"] }));

    expect(screen.queryByText("Vietnamese")).not.toBeInTheDocument();
    expect(screen.getByText("German (Germany)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Translate with agent" }));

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
});
