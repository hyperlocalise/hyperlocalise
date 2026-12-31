// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  undo: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      job: {
        get: mocks.getJob,
        undoTranslationsAndWait: mocks.undo,
        retry: mocks.retry,
        cancel: mocks.cancel,
        managerNote: vi.fn().mockResolvedValue({
          note: { text: "", version: 0, updatedAt: null, updatedBy: null },
        }),
        listEvents: vi.fn().mockResolvedValue({ events: [] }),
        assignableOwners: vi.fn().mockResolvedValue({ members: [] }),
      },
    },
    loading: false,
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => null,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));
vi.mock("@/components/reports/workspace-task-report", () => ({
  WorkspaceTaskReport: () => <div>Report</div>,
}));

import { NativeJobDetailContent } from "./native-job-detail-content";

const job = {
  id: "job_1",
  projectId: "project_1",
  createdByUserId: "user_9",
  kind: "translation",
  type: "keys",
  assigneeType: "agent",
  externalProviderKind: null,
  status: "succeeded",
  ownerUserId: null,
  inputPayload: { sourceLocale: "en-US", targetLocales: ["fr-FR"], metadata: { title: "Release" } },
  createdAt: "2026-11-16T00:00:00.000Z",
  updatedAt: "2026-11-16T00:00:00.000Z",
};

function renderPage(props: Partial<ComponentProps<typeof NativeJobDetailContent>> = {}) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <NativeJobDetailContent
          jobId="job_1"
          organizationSlug="acme"
          projectId="project_1"
          currentUserId="user_1"
          {...props}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

const manager = { canManageAnyJobs: true, canEditJobFields: true };

async function undo() {
  await userEvent.click(await screen.findByRole("button", { name: "More job actions" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Undo translations…" }));
  await userEvent.click(await screen.findByRole("button", { name: "Undo translations" }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("undoing a job's translations", () => {
  it("says how many went back and why the others stayed", async () => {
    mocks.getJob.mockResolvedValue({ job });
    mocks.undo.mockResolvedValue({
      operationId: "undo:1",
      restoredCount: 1200,
      skippedChangedCount: 3,
      skippedLockedCount: 1,
      skippedSourceReviewCount: 0,
    });
    renderPage(manager);
    await undo();

    expect(await screen.findByText("1,200 translations undone")).toBeVisible();
    expect(screen.getByText("3 translations changed since then and stay.")).toBeVisible();
    expect(screen.getByText("1 translation is locked and stays.")).toBeVisible();
    expect(screen.queryByText(/source text waits/)).toBeNull();
    expect(mocks.undo).toHaveBeenCalledWith("acme", "job_1", {}, expect.anything());
  });

  it("is offered for a job that failed after it saved some translations", async () => {
    mocks.getJob.mockResolvedValue({ job: { ...job, status: "failed" } });
    mocks.undo.mockReturnValue(new Promise(() => undefined));
    renderPage(manager);
    await undo();

    expect(mocks.undo).toHaveBeenCalledWith("acme", "job_1", {}, expect.anything());
  });

  it("doesn't hide why a later action failed", async () => {
    mocks.getJob.mockResolvedValue({ job: { ...job, status: "failed" } });
    mocks.undo.mockResolvedValue({
      operationId: "undo:1",
      restoredCount: 1,
      skippedChangedCount: 3,
      skippedLockedCount: 0,
      skippedSourceReviewCount: 0,
    });
    mocks.retry.mockImplementation(async () => {
      const running = { job: { ...job, status: "running" } };
      mocks.getJob.mockResolvedValue(running);
      return running;
    });
    mocks.cancel.mockRejectedValue(
      new GoSvcClientError({ code: "job_action_unavailable", message: "no", status: 409 }),
    );
    renderPage(manager);
    await undo();
    await screen.findByText("3 translations changed since then and stay.");

    await userEvent.click(screen.getByRole("button", { name: "Retry job" }));
    await waitFor(() => expect(mocks.retry).toHaveBeenCalled());
    await userEvent.click(await screen.findByRole("button", { name: "More job actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Cancel job" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Cancel job" }));

    expect(await screen.findByText("Couldn't cancel the job")).toBeVisible();
  });

  it("shows that it is at work", async () => {
    mocks.getJob.mockResolvedValue({ job });
    mocks.undo.mockReturnValue(new Promise(() => undefined));
    renderPage(manager);
    await undo();

    expect((await screen.findAllByText("Undoing translations")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "More job actions" })).toBeDisabled();
  });

  it("doesn't claim that nothing changed when it stops part way", async () => {
    mocks.getJob.mockResolvedValue({ job });
    mocks.undo.mockRejectedValue(
      new GoSvcClientError({ code: "operation_timeout", message: "This took too long" }),
    );
    renderPage(manager);
    await undo();

    await waitFor(() =>
      expect(
        screen.getByText("Couldn't undo all translations").closest("[role=alert]"),
      ).toHaveTextContent("Some may already be back"),
    );
  });

  it.each([
    ["someone who doesn't manage the project", job, { canEditJobFields: true }],
    ["a job that still runs", { ...job, status: "running" }, manager],
    ["a person's task", { ...job, kind: "proofread", assigneeType: "user" }, manager],
  ])("isn't offered for %s", async (_, shown, props) => {
    mocks.getJob.mockResolvedValue({ job: shown });
    renderPage(props);

    await screen.findAllByText("Release");
    const more = screen.queryByRole("button", { name: "More job actions" });
    if (more) await userEvent.click(more);
    expect(screen.queryByRole("menuitem", { name: "Undo translations…" })).toBeNull();
  });
});
