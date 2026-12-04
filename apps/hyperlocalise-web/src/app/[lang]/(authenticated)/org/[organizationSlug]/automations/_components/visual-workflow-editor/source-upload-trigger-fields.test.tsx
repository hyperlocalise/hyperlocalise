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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { VisualWorkflowSourceUploadTriggerConfig } from "@/lib/visual-workflows/schema/types";

import type { SourceUploadProjectFiles } from "./source-upload-project-files";
import { SourceUploadTriggerFields } from "./source-upload-trigger-fields";

const PROJECTS = [
  { id: "proj_web", name: "Web app" },
  { id: "proj_docs", name: "Docs" },
];

const FILES: Record<string, string[]> = {
  proj_web: ["locales/en/app.json", "locales/en/web/home.json", "locales/fr/app.json", "readme.md"],
  proj_docs: ["guides/intro.md"],
};

function fakeProjectFiles(): SourceUploadProjectFiles {
  return {
    organizationSlug: "acme",
    load: vi.fn(async (projectId: string) => FILES[projectId] ?? []),
  };
}

function Harness({
  initial,
  onChange,
  projectFiles,
}: {
  initial: VisualWorkflowSourceUploadTriggerConfig;
  onChange: (config: VisualWorkflowSourceUploadTriggerConfig) => void;
  projectFiles?: SourceUploadProjectFiles;
}) {
  const [config, setConfig] = useState(initial);
  return (
    <SourceUploadTriggerFields
      config={config}
      projects={PROJECTS}
      projectFiles={projectFiles}
      onChangeConfig={(next) => {
        setConfig(next);
        onChange(next);
      }}
    />
  );
}

function renderFields(
  initial: VisualWorkflowSourceUploadTriggerConfig = { kind: "trigger.source_upload" },
  projectFiles?: SourceUploadProjectFiles,
) {
  const onChange = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Harness initial={initial} onChange={onChange} projectFiles={projectFiles} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe("SourceUploadTriggerFields file picker", () => {
  it("checks a folder and a file and saves them as patterns for that project", async () => {
    const { onChange, user } = renderFields(
      { kind: "trigger.source_upload", projectId: "proj_web", pathPatterns: ["*.mdx"] },
      fakeProjectFiles(),
    );

    await user.click(screen.getByRole("button", { name: "Browse files" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("button", { name: "Open locales" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "locales/en" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "readme.md" }));

    // A checked folder covers what is inside it.
    await user.click(within(dialog).getByRole("button", { name: "Open en" }));
    const inherited = within(dialog).getByRole("checkbox", { name: "locales/en/app.json" });
    expect(inherited.getAttribute("aria-checked")).toBe("true");
    expect(inherited.hasAttribute("data-disabled")).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Use selection" }));
    expect(onChange).toHaveBeenLastCalledWith({
      kind: "trigger.source_upload",
      projectId: "proj_web",
      pathSyntax: undefined,
      pathPatterns: ["*.mdx", "locales/en/**", "/readme.md"],
    });
  });

  it("starts with earlier picks checked and drops the ones unchecked", async () => {
    const { onChange, user } = renderFields(
      {
        kind: "trigger.source_upload",
        projectId: "proj_web",
        pathPatterns: ["locales/fr/**", "/readme.md"],
      },
      fakeProjectFiles(),
    );

    await user.click(screen.getByRole("button", { name: "Browse files" }));
    const dialog = await screen.findByRole("dialog");
    const fr = await within(dialog).findByRole("checkbox", { name: "locales/fr" });
    expect(fr.getAttribute("aria-checked")).toBe("true");
    await user.click(within(dialog).getByRole("button", { name: "Remove readme.md" }));
    await user.click(within(dialog).getByRole("button", { name: "Use selection" }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: "proj_web", pathPatterns: ["locales/fr/**"] }),
    );
  });

  it("asks for a project before listing files", async () => {
    const { user } = renderFields({ kind: "trigger.source_upload" }, fakeProjectFiles());

    await user.click(screen.getByRole("button", { name: "Browse files" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("tree")).toBeNull();
    expect(
      within(dialog).getByRole("button", { name: "Use selection" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("only offers the picker for glob patterns", async () => {
    renderFields(
      { kind: "trigger.source_upload", pathSyntax: "regex", pathPatterns: ["^docs/"] },
      fakeProjectFiles(),
    );
    expect(screen.queryByRole("button", { name: "Browse files" })).toBeNull();
  });
});

describe("SourceUploadTriggerFields match count", () => {
  it("counts the project's files the filter lets through and lists a few", async () => {
    renderFields(
      { kind: "trigger.source_upload", projectId: "proj_web", pathPatterns: ["locales/en/**"] },
      fakeProjectFiles(),
    );

    expect(await screen.findByText("2 of 4 files in Web app match")).toBeTruthy();
    expect(screen.getByText("locales/en/app.json")).toBeTruthy();
    expect(screen.getByText("locales/en/web/home.json")).toBeTruthy();
  });

  it("says when no current file matches", async () => {
    renderFields(
      { kind: "trigger.source_upload", projectId: "proj_web", pathPatterns: ["*.po"] },
      fakeProjectFiles(),
    );

    expect(await screen.findByText("0 of 4 files in Web app match")).toBeTruthy();
    expect(screen.getByText(/No current file matches/)).toBeTruthy();
  });

  it("asks for a project while the trigger watches every project", () => {
    renderFields({ kind: "trigger.source_upload", pathPatterns: ["*.json"] }, fakeProjectFiles());
    expect(screen.getByText("Choose a project to see which of its files match.")).toBeTruthy();
  });
});

describe("SourceUploadTriggerFields", () => {
  it("adds an example pattern and shows whether a path would start the workflow", async () => {
    const { onChange, user } = renderFields();

    expect(screen.getByText(/Every file starts the workflow/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add **/*.json" }));
    expect(onChange).toHaveBeenLastCalledWith({
      kind: "trigger.source_upload",
      pathPatterns: ["**/*.json"],
    });

    const tryPath = screen.getByRole("textbox", { name: "Try a path" });
    await user.type(tryPath, "locales/en/app.json");
    expect(screen.getByText("Starts the workflow")).toBeTruthy();

    await user.clear(tryPath);
    await user.type(tryPath, "docs/readme.md");
    expect(screen.getByText("Skipped: no pattern matches")).toBeTruthy();
  });

  it("explains a pattern that cannot be used", async () => {
    const { user } = renderFields({
      kind: "trigger.source_upload",
      pathSyntax: "regex",
      pathPatterns: ["^docs/"],
    });

    const pattern = screen.getByRole("textbox", { name: "Pattern 1" });
    await user.clear(pattern);
    await user.type(pattern, "(unclosed");
    expect(screen.getByText("This is not a valid pattern.")).toBeTruthy();
    expect(pattern.getAttribute("aria-invalid")).toBe("true");
  });

  it("removes the last pattern and goes back to every file", async () => {
    const { onChange, user } = renderFields({
      kind: "trigger.source_upload",
      pathPatterns: ["*.json"],
    });

    await user.click(screen.getByRole("button", { name: "Remove pattern 1" }));
    expect(onChange).toHaveBeenLastCalledWith({
      kind: "trigger.source_upload",
      pathPatterns: undefined,
    });
  });

  it("runs on new files only when chosen", async () => {
    const { onChange, user } = renderFields();

    await user.click(screen.getByRole("tab", { name: "New files only" }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: "trigger.source_upload", uploads: "new" });
  });
});
