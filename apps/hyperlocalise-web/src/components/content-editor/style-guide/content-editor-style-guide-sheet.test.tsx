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
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { EditorGuidance } from "@/lib/go-svc/go-svc-guidelines-api";

const { getEditorGuidanceMock } = vi.hoisted(() => ({ getEditorGuidanceMock: vi.fn() }));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: { guidelines: { getEditorGuidance: getEditorGuidanceMock } },
  }),
}));

vi.mock("@/packages/documents/editing-markdown/markdown-content", () => ({
  MarkdownPreview: ({ value, emptyMessage }: { value: string; emptyMessage?: string }) => (
    <div>{value.trim() ? value : emptyMessage}</div>
  ),
}));

import { ContentEditorStyleGuideSheet } from "./content-editor-style-guide-sheet";

function createGuidance(overrides: Partial<EditorGuidance> = {}): EditorGuidance {
  return {
    styleGuide: "Keep product names in English.",
    projectSource: "native",
    guidelineDocuments: [],
    taskScoped: false,
    ...overrides,
  };
}

function renderSheet(
  load: () => Promise<EditorGuidance>,
  options?: { canWriteProjects?: boolean },
) {
  getEditorGuidanceMock.mockImplementation(load);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          {children}
        </IntlProvider>
      </QueryClientProvider>
    );
  }

  return render(
    <ContentEditorStyleGuideSheet
      organizationSlug="acme"
      projectId="project_1"
      open
      onOpenChange={vi.fn()}
      canWriteProjects={options?.canWriteProjects ?? true}
    />,
    { wrapper: Wrapper },
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ContentEditorStyleGuideSheet", () => {
  it("renders markdown style guide content and a settings link for native projects", async () => {
    renderSheet(async () => createGuidance());

    expect(await screen.findByText("Keep product names in English.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Style guide" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Edit in settings" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_1/settings",
    );
  });

  it("shows an empty state when the project has no style guide", async () => {
    renderSheet(async () => createGuidance({ styleGuide: "" }));

    expect(
      await screen.findByText("No style guide yet. Add one in project settings."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Edit in settings" })).toBeTruthy();
  });

  it.each([
    ["the project is provider-managed", { projectSource: "external_tms" as const }, true],
    ["the viewer cannot write projects", {}, false],
    ["the viewer is here only through a task", { taskScoped: true }, true],
  ])("hides the settings link when %s", async (_case, overrides, canWriteProjects) => {
    renderSheet(async () => createGuidance(overrides), { canWriteProjects });

    expect(await screen.findByText("Keep product names in English.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit in settings" })).toBeNull();
  });

  it("shows a loading state while the style guide is fetching", () => {
    renderSheet(() => new Promise(() => {}));

    expect(screen.getByText("Loading style guide...")).toBeTruthy();
  });

  it("shows an error when the style guide fails to load", async () => {
    renderSheet(async () => {
      throw new Error("failed");
    });

    expect(await screen.findByText("Couldn't load the style guide.")).toBeTruthy();
  });
});
