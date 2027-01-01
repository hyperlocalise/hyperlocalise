"use client";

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
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const shell = vi.hoisted(() => ({
  pathname: "/en/org/acme/glossaries",
  search: "",
  role: "admin" as string | null,
  plan: { automations: true, queriesBoard: true },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => shell.pathname,
  useSearchParams: () => new URLSearchParams(shell.search),
}));
vi.mock("@/components/app-shell/store/app-shell-role-context", () => ({
  useAppShellRole: () => shell.role,
}));
vi.mock("@/components/app-shell/store/app-shell-session-context", () => ({
  useAppShellSession: () => ({ currentUser: { id: "user-1" } }),
}));
vi.mock("@/components/app-shell/store/app-shell-store-context", () => ({
  useAppShellStore: () => ({ workspaceFeatureFlags: shell.plan }),
}));
vi.mock("../glossaries/_components/glossaries-page-content", () => ({
  GlossariesPageContent: (props: object) => <p>glossaries {JSON.stringify(props)}</p>,
}));

vi.mock("../dictionaries/_components/dictionaries-page-content", () => ({
  get DictionariesPageContent(): never {
    throw new Error("Failed to load chunk");
  },
}));
vi.mock("../projects/[projectId]/files/_components/project-files-page-content", () => ({
  ProjectFilesPageContent: () => <p>files</p>,
}));
vi.mock("../projects/[projectId]/files/_components/project-file-content-editor-loading", () => ({
  ProjectFileContentEditorEarly: () => <p>editor</p>,
}));

import { loadPageAhead } from "@/lib/navigation/page-ahead";

import { EarlyPage, earlyPageOf, pageAheadOf } from "./early-page";
import { pageAccess } from "./page-access";
import { pageCode } from "./page-code";

const workspace = {
  role: "admin",
  userId: "user-1",
  plan: shell.plan,
} as unknown as Parameters<typeof earlyPageOf>[1];

describe("earlyPageOf", () => {
  it.each([
    "/en/org/acme/dashboard",
    "/org/acme/projects",
    "/en/org/acme/projects/p1",
    "/en/org/acme/projects/p1/files",
    "/en/org/acme/projects/p1/files/content-editor",
    "/en/org/acme/glossaries/g1",
    "/en/org/acme/projects/p1/issue-sheet/q1",
    "/en/org/acme/settings/teams",
  ])("has the page of %s", (pathname) => {
    expect(earlyPageOf(pathname, workspace)).toBeTruthy();
  });

  it.each([
    ["a page that is not listed", "/en/org/acme/inbox"],
    ["a page below a listed one", "/en/org/acme/projects/p1/jobs/j1"],
    ["a page below one thing", "/en/org/acme/glossaries/g1/imports"],
    ["a page that adds a thing", "/en/org/acme/glossaries/new"],
    ["a glossary of another TMS", "/en/org/acme/glossaries/crowdin:glossary:42"],
    ["a project of another TMS", "/en/org/acme/projects/ext%3Acrowdin%3A99"],
  ])("has none for %s", (_, pathname) => {
    expect(earlyPageOf(pathname, workspace)).toBeFalsy();
  });

  it("has none for a page that the plan leaves out", () => {
    const plan = { ...workspace.plan, automations: false };
    expect(earlyPageOf("/en/org/acme/automations", { ...workspace, plan })).toBeFalsy();
  });
});

describe("pageAheadOf", () => {
  it("also has a page that needs the server, which never shows early", () => {
    const pathname = "/en/org/acme/projects/p1/jobs/j1";
    expect(pageAheadOf(pathname, workspace)).toBeTruthy();
    expect(earlyPageOf(pathname, workspace)).toBeFalsy();
  });
});

describe("EarlyPage", () => {
  afterEach(() => {
    cleanup();
    Object.assign(shell, {
      pathname: "/en/org/acme/glossaries",
      search: "",
      role: "admin",
    });
  });

  it("shows the page out of reach, with what the role may do", async () => {
    await act(async () => render(<EarlyPage fallback="skeleton" />));
    const page = await screen.findByText(/^glossaries/);
    expect(page.closest("[inert]")).not.toBeNull();
    expect(page.textContent).toContain(
      JSON.stringify({ organizationSlug: "acme", ...pageAccess.glossaries("admin") }),
    );
  });

  it.each([
    ["the file that was open", "files", "sourcePath=a.json&locale=de-DE&branch=main", "files"],
    ["any place in the editor", "files/content-editor", "sourcePath=a.json&segment=1", "editor"],
  ])("shows the page when the address says %s", async (_, page, search, text) => {
    Object.assign(shell, { pathname: `/en/org/acme/projects/p1/${page}`, search });
    await act(async () => render(<EarlyPage fallback="skeleton" />));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("keeps the general skeleton when the code of the page doesn't load", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    shell.pathname = "/en/org/acme/dictionaries";
    const { container } = render(<EarlyPage fallback="skeleton" />);
    await waitFor(() => expect(logged).toHaveBeenCalled());
    expect(container.textContent).toBe("skeleton");
    logged.mockRestore();
  });

  it("leaves the page out of the HTML, where the page itself follows", () => {
    expect(renderToString(<EarlyPage fallback="skeleton" />)).toBe("skeleton");
  });

  it.each([
    ["for someone without a role, such as a vendor", { role: null }],
    ["when the address has parameters, which can open a dialog", { search: "create=1" }],
    [
      "when the address of the files opens a dialog",
      { pathname: "/en/org/acme/projects/p1/files", search: "sourcePath=a.json&upload=1" },
    ],
  ])("shows the general skeleton %s", (_, change) => {
    Object.assign(shell, change);
    expect(render(<EarlyPage fallback="skeleton" />).container.textContent).toBe("skeleton");
  });
});

describe("the code of a page about to be opened", () => {
  it("loads for a page that is listed", async () => {
    const load = vi.spyOn(pageCode, "glossaries");
    loadPageAhead("/en/org/acme/glossaries?sort=name");
    loadPageAhead("/en/org/acme/glossaries/g1/imports");
    loadPageAhead("/en/org/acme/inbox");
    expect(load).toHaveBeenCalledOnce();
  });
});
