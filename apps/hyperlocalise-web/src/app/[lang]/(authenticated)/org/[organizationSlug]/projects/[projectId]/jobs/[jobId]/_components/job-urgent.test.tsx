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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  setUrgent: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      job: {
        get: mocks.getJob,
        setUrgent: mocks.setUrgent,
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

const file = (id: string, urgent = false) => ({
  id,
  path: `locales/${id}.json`,
  branch: "main",
  stringCount: 3,
  urgent,
});

const task = {
  id: "job_1",
  projectId: "project_1",
  createdByUserId: "user_9",
  kind: "proofread",
  type: "keys",
  externalProviderKind: null,
  status: "waiting_for_review",
  ownerUserId: "user_1",
  ownerType: "user",
  urgent: false,
  urgentFileCount: 0,
  files: [file("checkout"), file("home")],
  inputPayload: {
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    metadata: { title: "Release strings", workflowTaskStep: "proofread" },
  },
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

async function openFilesTab() {
  await userEvent.click(await screen.findByRole("tab", { name: "Files" }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("urgent jobs and files", () => {
  it("lets a manager mark the whole job", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.setUrgent.mockResolvedValue({ job: { ...task, urgent: true } });
    renderPage({ canManageAnyJobs: true, canEditJobFields: true });

    await userEvent.click(await screen.findByRole("button", { name: "Mark as urgent" }));
    expect(mocks.setUrgent).toHaveBeenCalledWith("acme", "job_1", { urgent: true });
    expect(await screen.findByRole("button", { name: "Urgent, remove the mark" })).toBeTruthy();
    // Screen readers get the same word from an element of its own, so look for the mark.
    expect(await screen.findByText("Saved", { selector: "[data-slot=done-mark]" })).toBeVisible();
  });

  it("lets a manager mark one file, and counts it beside the job", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.setUrgent.mockResolvedValue({
      job: { ...task, urgentFileCount: 1, files: [file("home", true), file("checkout")] },
    });
    renderPage({ canManageAnyJobs: true, canEditJobFields: true });

    await openFilesTab();
    await userEvent.click(
      await screen.findByRole("button", { name: "Mark as urgent: locales/home.json" }),
    );
    expect(mocks.setUrgent).toHaveBeenCalledWith("acme", "job_1", {
      urgent: true,
      sourceFileId: "home",
    });
    await screen.findByRole("button", {
      name: "Urgent, remove the mark from locales/home.json",
    });
    expect(screen.getByText("1 urgent file")).toBeTruthy();
    const link = screen.getByRole("link", { name: "home.json" });
    expect(
      new URL(link.getAttribute("href")!, "https://x.test").searchParams.get("sourcePath"),
    ).toBe("locales/home.json");
  });

  it("shows the owner what is urgent, without the buttons", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, urgentFileCount: 1, files: [file("home", true), file("checkout")] },
    });
    renderPage();

    expect(await screen.findByText("1 urgent file")).toBeTruthy();
    await openFilesTab();
    expect(screen.getByText("Urgent")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /urgent/i })).toBeNull();
  });

  it("says nothing about urgency once the job is finished", async () => {
    mocks.getJob.mockResolvedValue({
      job: { ...task, status: "succeeded", urgent: true, files: [file("home", true), file("a")] },
    });
    renderPage({ canManageAnyJobs: true, canEditJobFields: true });

    await openFilesTab();
    await screen.findByText("home.json");
    expect(screen.queryByText(/urgent/i)).toBeNull();
  });

  it("says so when someone finished the job in the meantime", async () => {
    mocks.getJob.mockResolvedValue({ job: task });
    mocks.setUrgent.mockRejectedValue(
      new GoSvcClientError({ code: "job_finished", message: "job_finished", status: 409 }),
    );
    renderPage({ canManageAnyJobs: true, canEditJobFields: true });

    await userEvent.click(await screen.findByRole("button", { name: "Mark as urgent" }));
    await waitFor(() =>
      expect(
        screen
          .getByText("This job is already finished, so it can't be marked as urgent")
          .closest("[role=alert]"),
      ).toHaveTextContent("Couldn't change the urgent mark"),
    );
  });
});
