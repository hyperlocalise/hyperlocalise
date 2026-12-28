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

import { QueryClient, QueryClientProvider, type UseQueryResult } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GlossaryProjectRecord } from "@/lib/glossary/glossary-api.schema";
import type { GlossaryTermCandidatesResponse } from "@/lib/go-svc/go-svc-client.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { WorkspaceGlossaryTermFinder } from "./workspace-glossary-term-finder";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  accept: vi.fn(),
  ignore: vi.fn(),
  restore: vi.fn(),
  files: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error, info: mocks.info },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      glossary: {
        termCandidates: {
          find: mocks.find,
          accept: mocks.accept,
          ignore: mocks.ignore,
          restore: mocks.restore,
        },
      },
      project: { files: mocks.files },
    },
  }),
}));

const PROJECTS = [
  { projectId: "project-1", projectName: "Marketing site" },
  { projectId: "project-2", projectName: "Help center" },
] as GlossaryProjectRecord[];

const candidate = (term: string) => ({
  term,
  occurrences: 5,
  strings: 4,
  examples: [
    {
      before: "Open the ",
      match: term,
      after: " page",
      projectName: "Marketing site",
      sourcePath: "en.json",
      key: "open",
    },
  ],
});

const found = (
  terms: string[],
  rest: Partial<GlossaryTermCandidatesResponse> = {},
): GlossaryTermCandidatesResponse => ({
  candidates: terms.map(candidate),
  total: terms.length,
  ignoredCount: 0,
  scannedStrings: 10,
  truncated: false,
  ...rest,
});

function renderTab({
  projects = PROJECTS,
  canReview = true,
  onManageProjects,
}: {
  projects?: GlossaryProjectRecord[];
  canReview?: boolean;
  onManageProjects?: () => void;
} = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceGlossaryTermFinder
          organizationSlug="acme"
          glossaryId="glossary-1"
          projectsQuery={
            { data: projects, isPending: false, isError: false } as UseQueryResult<
              GlossaryProjectRecord[]
            >
          }
          canReview={canReview}
          onManageProjects={onManageProjects}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const lastQuery = () => mocks.find.mock.lastCall?.[2];

afterEach(() => {
  vi.resetAllMocks();
});

describe("WorkspaceGlossaryTermFinder", () => {
  it("searches one file of a project, and every file again for another project", async () => {
    mocks.find.mockResolvedValue(found(["dashboard"]));
    mocks.files.mockResolvedValue({
      files: [{ sourcePath: "en.json" }, { sourcePath: "help.md" }],
    });
    renderTab();
    await screen.findByText("1 term found");
    expect(lastQuery()).toEqual({ minOccurrences: 3, maxWords: 4 });
    expect(screen.queryByRole("combobox", { name: "File" })).toBeNull();

    await userEvent.click(screen.getByRole("combobox", { name: "Project" }));
    await userEvent.click(await screen.findByRole("option", { name: "Marketing site" }));
    await userEvent.type(await screen.findByRole("combobox", { name: "File" }), "help");
    await userEvent.click(await screen.findByRole("option", { name: "help.md" }));
    await waitFor(() =>
      expect(lastQuery()).toEqual({
        minOccurrences: 3,
        maxWords: 4,
        projectId: "project-1",
        sourcePath: "help.md",
      }),
    );

    await userEvent.click(screen.getByRole("combobox", { name: "Project" }));
    await userEvent.click(await screen.findByRole("option", { name: "Help center" }));
    await waitFor(() =>
      expect(lastQuery()).toEqual({ minOccurrences: 3, maxWords: 4, projectId: "project-2" }),
    );
  });

  it("takes added terms off the list and says how many the glossary already had", async () => {
    mocks.find.mockResolvedValueOnce(found(["dashboard", "workspace", "checkout"]));
    mocks.find.mockResolvedValue(found(["checkout"]));
    mocks.accept.mockResolvedValue({ added: 1, skipped: 1, proposed: false });
    renderTab();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select dashboard" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select workspace" }));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("1 term found")).toBeTruthy();
    expect(mocks.accept).toHaveBeenCalledWith("acme", "glossary-1", ["dashboard", "workspace"]);
    const bar = within(screen.getByRole("toolbar", { name: "Actions for selected rows" }));
    expect(bar.getByText("Added 1 term to the glossary")).toBeTruthy();
    expect(bar.getByText("1 term was already in the glossary")).toBeTruthy();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("keeps the terms selected when they could not be added", async () => {
    mocks.find.mockResolvedValue(found(["dashboard", "workspace"]));
    mocks.accept.mockRejectedValue(
      new GoSvcClientError({ code: "service_unavailable", message: "Try later", status: 503 }),
    );
    renderTab();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select all terms" }));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    const failure = await screen.findByRole("alert");
    expect(failure.textContent).toContain("Couldn't add these terms");
    expect(failure.textContent).toContain("Try later");
    expect(mocks.error).not.toHaveBeenCalled();
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("says in its row why one term could not be ignored", async () => {
    mocks.find.mockResolvedValue(found(["dashboard", "workspace"]));
    mocks.ignore.mockRejectedValue(
      new GoSvcClientError({ code: "service_unavailable", message: "Try later", status: 503 }),
    );
    renderTab();
    await userEvent.click((await screen.findAllByRole("button", { name: /^Ignore/ }))[1]!);

    const failure = await screen.findByRole("alert");
    expect(failure.textContent).toContain("Couldn't ignore these terms");
    expect(failure.closest("tr")?.textContent).toContain("workspace");
  });

  it("offers to undo an ignored term", async () => {
    mocks.find.mockResolvedValue(found(["dashboard"]));
    mocks.ignore.mockResolvedValue({ ignored: 1 });
    mocks.restore.mockResolvedValue({ restored: 1 });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Ignore dashboard" }));

    const mark = await screen.findByText("Ignored");
    expect(mark.closest("tr")?.textContent).toContain("dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Undo ignoring dashboard" }));
    await waitFor(() =>
      expect(mocks.restore).toHaveBeenCalledWith("acme", "glossary-1", ["dashboard"]),
    );
    expect(await screen.findByText("Restored")).toBeTruthy();
  });

  it("tells a contributor that a manager reviews the terms", async () => {
    mocks.find.mockResolvedValue(found(["dashboard"]));
    mocks.accept.mockResolvedValue({ added: 1, skipped: 0, proposed: true });
    renderTab({ canReview: false });
    expect(await screen.findByText(/A glossary manager reviews/)).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Add dashboard" }));
    expect(await screen.findByText("Sent for review")).toBeTruthy();
  });

  it("asks for a project when none is linked, and searches nothing", async () => {
    const onManageProjects = vi.fn();
    renderTab({ projects: [], onManageProjects });
    await userEvent.click(screen.getByRole("button", { name: "Manage projects" }));
    expect(onManageProjects).toHaveBeenCalled();
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("says when the list or the search is cut short, and when there is no text", async () => {
    mocks.find.mockResolvedValue(found(["dashboard"], { total: 340, truncated: true }));
    const { unmount } = renderTab();
    expect(await screen.findByText("Top 1 of 340 terms found")).toBeTruthy();
    expect(screen.getByText("Only part of the text was searched")).toBeTruthy();
    unmount();

    mocks.find.mockResolvedValue(found([], { scannedStrings: 0 }));
    renderTab();
    expect(await screen.findByText(/no source text to search/)).toBeTruthy();
  });

  it("offers a retry when the search fails", async () => {
    mocks.find.mockRejectedValueOnce(
      new GoSvcClientError({ code: "service_unavailable", message: "Try later", status: 503 }),
    );
    mocks.find.mockResolvedValue(found(["dashboard"]));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("1 term found")).toBeTruthy();
  });
});
