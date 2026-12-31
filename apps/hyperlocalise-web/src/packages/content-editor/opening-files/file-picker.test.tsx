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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { createBrowsedFile } from "@/packages/files/browsing-files/browsed-file.fixture";
import { renderWithIntl } from "@/packages/render-with-intl";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

vi.mock("@/packages/files/browsing-files/project-files-tree", () => ({
  ProjectFilesTree: ({
    files,
    onSelectFile,
    onActivateFile,
  }: {
    files: Array<{ sourcePath: string; filename: string }>;
    onSelectFile: (sourcePath: string) => void;
    onActivateFile?: (sourcePath: string) => void;
  }) => (
    <ul>
      {files.map((file) => (
        <li key={file.sourcePath}>
          <button type="button" onClick={() => onSelectFile(file.sourcePath)}>
            {file.filename}
          </button>
          <button
            type="button"
            onClick={() => onActivateFile?.(file.sourcePath)}
            aria-label={`Activate ${file.filename}`}
          >
            Activate
          </button>
        </li>
      ))}
    </ul>
  ),
}));

import { ContentEditorFileTreePicker, contentEditorSourcePathDisplayName } from "./file-picker";
import { ContentEditorLocaleSelect } from "./language-picker";

const homeFile = createBrowsedFile({
  sourcePath: "marketing/home.json",
  filename: "home.json",
});
const pricingFile = createBrowsedFile({
  sourcePath: "marketing/pricing.json",
  filename: "pricing.json",
});

async function openSourceFileDialog() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /^Source file/ }));
  await screen.findByRole("dialog", { name: "Choose source file" });
  return user;
}

describe("contentEditorSourcePathDisplayName", () => {
  it("returns the basename of a nested source path", () => {
    expect(contentEditorSourcePathDisplayName("lang/en-US.json")).toBe("en-US.json");
  });

  it("returns the original path when it has no directories", () => {
    expect(contentEditorSourcePathDisplayName("en-US.json")).toBe("en-US.json");
  });
});

describe("ContentEditorLocaleSelect", () => {
  it("filters locales by name or code and selects the match", async () => {
    const onTargetLocaleChange = vi.fn();
    renderWithIntl(
      <ContentEditorLocaleSelect
        targetLocales={["fr", "es", "ja", "zh-TW"]}
        selectedTargetLocale="fr"
        onTargetLocaleChange={onTargetLocaleChange}
      />,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Target language" }));
    await user.type(await screen.findByLabelText("Search languages"), "japan");

    const match = screen.getByRole("option");
    expect(match).toHaveTextContent("Japanese");
    await user.click(match);

    expect(onTargetLocaleChange).toHaveBeenCalledWith("ja");
  });

  it("shows how much of the project is done in each language", async () => {
    renderWithIntl(
      <ContentEditorLocaleSelect
        targetLocales={["fr", "es"]}
        selectedTargetLocale="fr"
        onTargetLocaleChange={vi.fn()}
        progress={new Map([["fr", { translated: 99.6, approved: 40 }]])}
      />,
    );

    await userEvent.setup().click(screen.getByRole("combobox", { name: "Target language" }));
    expect(await screen.findByText("Translated across the project")).toBeInTheDocument();
    const french = screen.getByRole("option", { name: /French/ });
    expect(french).toHaveTextContent("99% translated, 40% approved");
    expect(screen.getByRole("option", { name: /Spanish/ })).not.toHaveTextContent("%");
  });

  it("is plain text when there is only one language", () => {
    renderWithIntl(
      <ContentEditorLocaleSelect
        targetLocales={["fr"]}
        selectedTargetLocale="fr"
        onTargetLocaleChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Target language" })).toHaveTextContent("French");
  });

  it("shows an empty state when nothing matches", async () => {
    renderWithIntl(
      <ContentEditorLocaleSelect
        targetLocales={["fr", "es"]}
        selectedTargetLocale="fr"
        onTargetLocaleChange={vi.fn()}
      />,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Target language" }));
    await user.type(await screen.findByLabelText("Search languages"), "klingon");

    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No matching languages")).toBeInTheDocument();
  });
});

describe("ContentEditorFileTreePicker repository selection", () => {
  it("commits the chosen repository under the destination file path", async () => {
    const onSelectFile = vi.fn();
    const onRepositoryChange = vi.fn();

    renderWithIntl(
      <ContentEditorFileTreePicker
        files={[homeFile, pricingFile]}
        selectedSourcePath={homeFile.sourcePath}
        onSelectFile={onSelectFile}
        onSelectAllFiles={vi.fn()}
        repositoryFullNames={["__all__", "github:acme/web", "github:acme/docs"]}
        selectedRepositoryFullName="github:acme/web"
        onRepositoryChange={onRepositoryChange}
      />,
    );

    const user = await openSourceFileDialog();
    await user.click(screen.getByRole("button", { name: /^Code repository/ }));
    await user.click(await screen.findByRole("option", { name: "acme/docs" }));
    await user.click(screen.getByRole("button", { name: "pricing.json" }));
    await user.click(screen.getByRole("button", { name: "Open file" }));

    expect(onRepositoryChange).toHaveBeenCalledWith("github:acme/docs", pricingFile.sourcePath);
    expect(onSelectFile).toHaveBeenCalledWith(pricingFile.sourcePath);
    expect(onRepositoryChange.mock.invocationCallOrder[0]).toBeLessThan(
      onSelectFile.mock.invocationCallOrder[0]!,
    );
  });

  it("commits the chosen repository under All Files before navigating", async () => {
    const onSelectFile = vi.fn();
    const onSelectAllFiles = vi.fn();
    const onRepositoryChange = vi.fn();

    renderWithIntl(
      <ContentEditorFileTreePicker
        files={[homeFile, pricingFile]}
        selectedSourcePath={homeFile.sourcePath}
        onSelectFile={onSelectFile}
        onSelectAllFiles={onSelectAllFiles}
        repositoryFullNames={["__all__", "github:acme/web", "github:acme/docs"]}
        selectedRepositoryFullName="github:acme/web"
        onRepositoryChange={onRepositoryChange}
      />,
    );

    const user = await openSourceFileDialog();
    await user.click(screen.getByRole("button", { name: /^Code repository/ }));
    await user.click(await screen.findByRole("option", { name: "acme/docs" }));
    await user.click(screen.getByRole("button", { name: "All Files" }));
    await user.click(screen.getByRole("button", { name: "Open file" }));

    expect(onRepositoryChange).toHaveBeenCalledWith(
      "github:acme/docs",
      CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
    );
    expect(onSelectAllFiles).toHaveBeenCalledOnce();
    expect(onSelectFile).not.toHaveBeenCalled();
  });

  it("commits the destination path when a file is activated from the tree", async () => {
    const onSelectFile = vi.fn();
    const onRepositoryChange = vi.fn();

    renderWithIntl(
      <ContentEditorFileTreePicker
        files={[homeFile, pricingFile]}
        selectedSourcePath={homeFile.sourcePath}
        onSelectFile={onSelectFile}
        repositoryFullNames={["__all__", "github:acme/web", "github:acme/docs"]}
        selectedRepositoryFullName="github:acme/web"
        onRepositoryChange={onRepositoryChange}
      />,
    );

    const user = await openSourceFileDialog();
    await user.click(screen.getByRole("button", { name: /^Code repository/ }));
    await user.click(await screen.findByRole("option", { name: "acme/docs" }));
    await user.click(screen.getByRole("button", { name: "Activate pricing.json" }));

    expect(onRepositoryChange).toHaveBeenCalledWith("github:acme/docs", pricingFile.sourcePath);
    expect(onSelectFile).toHaveBeenCalledWith(pricingFile.sourcePath);
  });
});
