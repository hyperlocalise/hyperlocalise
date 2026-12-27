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
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const mocks = vi.hoisted(() => ({ get: vi.fn(), managerNote: vi.fn(), saveManagerNote: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    job: {
      ...mocks,
      listEvents: async () => ({ events: [] }),
      assignableOwners: async () => ({ members: [] }),
    },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));

import { NativeJobDetailContent } from "./native-job-detail-content";
import { WorkspaceJobManagerNote } from "./workspace-job-manager-note";

const none = { text: "", version: 0, updatedAt: null, updatedBy: null };
const note = (text: string, version: number, name = "Mia Tran") => ({
  text,
  version,
  updatedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(),
  updatedBy: { userId: name, name, avatarUrl: null },
});
const changedMeanwhile = () =>
  new GoSvcClientError({
    message: "Someone changed this note",
    status: 409,
    code: "manager_note_changed",
  });

function renderInApp(children: ReactNode) {
  render(
    <IntlProvider locale="en" onError={() => undefined}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {children}
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const renderNote = () =>
  renderInApp(<WorkspaceJobManagerNote organizationSlug="acme" jobId="job_1" />);

const button = (name: string) => screen.getByRole("button", { name });
const textBox = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Note for managers" });

describe("WorkspaceJobManagerNote", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("adds a first note with the keyboard and gives the focus back", async () => {
    mocks.managerNote.mockResolvedValue({ note: none });
    mocks.saveManagerNote.mockResolvedValue({ note: note("Budget is 4,000", 1) });
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Add a note for managers" }));
    expect(textBox()).toHaveFocus();
    expect(button("Save note")).toBeDisabled();
    await userEvent.type(textBox(), " Budget is 4,000{Control>}{Enter}{/Control}");

    expect(mocks.saveManagerNote).toHaveBeenCalledWith("acme", "job_1", {
      text: "Budget is 4,000",
      baseVersion: 0,
    });
    expect(await screen.findByText("5 hours ago")).toBeTruthy();
    expect(screen.getByText("Saved", { selector: "[data-slot=done-mark]" })).toBeVisible();
    expect(button("Edit note")).toHaveFocus();
  });

  it("removes the note when its text is emptied", async () => {
    mocks.managerNote.mockResolvedValue({ note: note("Old", 3) });
    mocks.saveManagerNote.mockResolvedValue({ note: { ...note("", 4) } });
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Edit note" }));
    await userEvent.clear(textBox());
    await userEvent.click(button("Save note"));
    expect(mocks.saveManagerNote).toHaveBeenCalledWith("acme", "job_1", {
      text: "",
      baseVersion: 3,
    });
    expect(await screen.findByRole("button", { name: "Add a note for managers" })).toHaveFocus();
    expect(screen.getByText("Removed", { selector: "[data-slot=done-mark]" })).toBeVisible();
  });

  it("shows what another manager wrote meanwhile, and replaces it only after that", async () => {
    mocks.managerNote.mockResolvedValueOnce({ note: note("First", 1) });
    mocks.managerNote.mockResolvedValue({ note: note("Theirs", 2, "Jonas Weber") });
    mocks.saveManagerNote.mockRejectedValueOnce(changedMeanwhile());
    mocks.saveManagerNote.mockResolvedValue({ note: note("First, mine", 3) });
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Edit note" }));
    await userEvent.type(textBox(), ", mine");
    await userEvent.click(button("Save note"));

    expect(
      await screen.findByText("Jonas Weber changed this note while you were writing"),
    ).toBeVisible();
    expect(screen.getByText("Theirs")).toBeVisible();
    expect(textBox()).toHaveValue("First, mine");
    await userEvent.click(button("Replace with mine"));
    expect(mocks.saveManagerNote).toHaveBeenLastCalledWith("acme", "job_1", {
      text: "First, mine",
      baseVersion: 2,
    });
    expect(await screen.findByRole("button", { name: "Edit note" })).toBeTruthy();
  });

  it("doesn't replace the other text while the keys are still held down", async () => {
    mocks.managerNote.mockResolvedValueOnce({ note: note("First", 1) });
    mocks.managerNote.mockResolvedValue({ note: note("Theirs", 2, "Jonas Weber") });
    mocks.saveManagerNote.mockRejectedValue(changedMeanwhile());
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Edit note" }));
    await userEvent.type(textBox(), ", mine{Control>}{Enter}{/Control}");
    await screen.findByRole("button", { name: "Replace with mine" });
    fireEvent.keyDown(textBox(), { key: "Enter", ctrlKey: true, repeat: true });
    expect(mocks.saveManagerNote).toHaveBeenCalledTimes(1);
    expect(textBox()).toHaveFocus();
  });

  it("keeps the text when saving fails, and never loses it to Escape", async () => {
    mocks.managerNote.mockResolvedValue({ note: none });
    mocks.saveManagerNote.mockRejectedValue(new Error("The server is busy."));
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Add a note for managers" }));
    await userEvent.type(textBox(), "Friday{Escape}");
    await userEvent.click(button("Save note"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The server is busy.");
    expect(textBox()).toHaveValue("Friday");

    await userEvent.click(button("Cancel"));
    expect(button("Add a note for managers")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.type(textBox(), "{Escape}");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("offers to load the note again when it doesn't load", async () => {
    mocks.managerNote.mockRejectedValueOnce(new Error("x"));
    mocks.managerNote.mockResolvedValue({ note: note("Here", 1) });
    renderNote();

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Here")).toBeTruthy();
  });
});

describe("the note on the job's page", () => {
  const job = {
    id: "job_1",
    projectId: "project_1",
    createdByUserId: "user_1",
    kind: "proofread",
    type: "file",
    externalProviderKind: null,
    status: "waiting_for_review",
    ownerUserId: "user_1",
    ownerType: "user",
    urgent: false,
    urgentFileCount: 0,
    files: [],
    inputPayload: {
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      metadata: { title: "Release strings", description: "Keep it short." },
    },
    createdAt: "2026-11-16T00:00:00.000Z",
    updatedAt: "2026-11-16T00:00:00.000Z",
  };
  const renderPage = (canManageAnyJobs: boolean) =>
    renderInApp(
      <NativeJobDetailContent
        jobId="job_1"
        organizationSlug="acme"
        projectId="project_1"
        currentUserId="user_1"
        canEditJobFields
        canManageAnyJobs={canManageAnyJobs}
      />,
    );

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("tells a manager who reads the description and who reads the note", async () => {
    mocks.get.mockResolvedValue({ job });
    mocks.managerNote.mockResolvedValue({ note: note("Budget is 4,000", 1) });
    renderPage(true);
    expect(await screen.findByText("Budget is 4,000")).toBeVisible();
    expect(screen.getByText("Only managers see this")).toBeVisible();
    expect(screen.getByText("Everyone on this job sees this")).toBeVisible();
  });

  it("shows and asks for nothing when the person is no manager", async () => {
    mocks.get.mockResolvedValue({ job });
    renderPage(false);
    expect(await screen.findByText("Keep it short.")).toBeVisible();
    expect(mocks.managerNote).not.toHaveBeenCalled();
    expect(screen.queryByText(/manager/i)).toBeNull();
    expect(screen.queryByText("Everyone on this job sees this")).toBeNull();
  });
});
