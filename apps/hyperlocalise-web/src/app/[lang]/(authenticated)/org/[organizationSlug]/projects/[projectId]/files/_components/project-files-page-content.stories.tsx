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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, waitFor } from "storybook/test";

import { TypographyP } from "@/components/ui/typography";

import { ProjectSectionTitle } from "../../_components/project-page-shell";
import { ProjectFilesBranchFilterView } from "./project-files-branch-filter-view";
import { bilingualUploadOption, ProjectFilesPageContentView } from "./project-files-page-content";
import { ProjectFilesTree } from "./project-files-tree";
import {
  createProjectFileRecord,
  nativeProjectBranchesFixture,
  projectFilesFixture,
  providerProjectBranchesFixture,
  providerProjectFilesFixture,
  selectedUploadFiles,
} from "./project-files.fixture";

const providerProjectId = "ext:crowdin:project_website";
const selectedFile = projectFilesFixture[0] ?? createProjectFileRecord();
const selectedProviderFile = providerProjectFilesFixture[0] ?? createProjectFileRecord();

function storyFilesTree({
  files,
  selectedSourcePath,
  onSelectSourcePath,
  showBranchFilter = false,
  selectedBranch = null,
  onSelectBranch,
  allowAllBranches = true,
  branches = providerProjectBranchesFixture,
  fileActions,
}: {
  files: typeof projectFilesFixture;
  selectedSourcePath: string | null;
  onSelectSourcePath: (sourcePath: string | null) => void;
  organizationSlug: string;
  projectId: string;
  highlightLocale: string | null;
  projectTargetLocales?: readonly string[] | null;
  nativeSourcePaths?: readonly string[] | null;
  showBranchFilter?: boolean;
  selectedBranch?: string | null;
  onSelectBranch?: (branch: string | null) => void;
  allowAllBranches?: boolean;
  branches?: typeof providerProjectBranchesFixture;
  fileActions?: Parameters<typeof ProjectFilesTree>[0]["fileActions"];
}) {
  return () => (
    <>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="min-w-0">
          <ProjectSectionTitle>Project files</ProjectSectionTitle>
          <TypographyP className="mt-0.5" size="small" tone="subtle">
            {files.length} file{files.length === 1 ? "" : "s"}
          </TypographyP>
        </div>
        {showBranchFilter ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <ProjectFilesBranchFilterView
              allowAllBranches={allowAllBranches}
              branches={branches}
              selectedBranch={selectedBranch}
              onSelectedBranchChange={onSelectBranch ?? (() => undefined)}
            />
          </div>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 p-2">
        <ProjectFilesTree
          files={files}
          selectedSourcePath={selectedSourcePath}
          onSelectFile={(sourcePath) => onSelectSourcePath(sourcePath)}
          fileActions={fileActions}
        />
      </div>
    </>
  );
}

const meta = {
  title: "App/Project/Files/Page",
  component: ProjectFilesPageContentView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: "acme",
    projectId: "project_website",
    files: projectFilesFixture,
    resolvedFiles: projectFilesFixture,
    isFilesLoading: false,
    isFilesFetching: false,
    selectedSourcePath: selectedFile.sourcePath,
    highlightLocale: "fr-FR",
    selectedFiles: [],
    isUploading: false,
    onSelectSourcePath: () => undefined,
    onAddSelectedFiles: () => undefined,
    onRemoveSelectedFile: () => undefined,
    onUploadSelectedFiles: () => undefined,
    filesTree: storyFilesTree({
      files: projectFilesFixture,
      selectedSourcePath: selectedFile.sourcePath,
      onSelectSourcePath: () => undefined,
      organizationSlug: "acme",
      projectId: "project_website",
      highlightLocale: "fr-FR",
      projectTargetLocales: ["fr-FR", "de-DE"],
    }),
  },
} satisfies Meta<typeof ProjectFilesPageContentView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RepositoryFiles: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Files" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Project files" })).toBeInTheDocument();
    await expect(canvas.getByText("3 files")).toBeInTheDocument();
    await expect(canvas.getAllByText("marketing/home.json").length).toBeGreaterThan(0);
    await expect(canvas.queryByRole("link", { name: "Open Editor" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Translate with agent" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Import translations" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Download" })).toBeNull();
    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });
  },
};

export const ReadyToUpload: Story = {
  args: {
    selectedFiles: selectedUploadFiles,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ready to upload")).toBeInTheDocument();
    await expect(canvas.getByText("marketing/new-checkout.json")).toBeInTheDocument();
  },
};

const bilingualUploadFile = new File(["<xliff/>"], "checkout/acme-checkout.xliff", {
  type: "application/xliff+xml",
});

const catalogUploadFile = new File(["{}"], "app/ios/Localizable.xcstrings", {
  type: "application/json",
});

const PROJECT_LOCALES = ["de-DE", "fr-FR", "ja-JP"];

function uploadKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function bilingualUploads(targetLocale = "fr-FR") {
  return new Map([
    [
      uploadKey(bilingualUploadFile),
      bilingualUploadOption(
        {
          format: "xliff",
          sourceLocale: "en-US",
          totalUnits: 150,
          targets: [{ locale: targetLocale, translatedUnits: 142 }],
        },
        PROJECT_LOCALES,
        true,
      ),
    ],
  ]);
}

function catalogUploads() {
  return new Map([
    [
      uploadKey(catalogUploadFile),
      bilingualUploadOption(
        {
          format: "xcstrings",
          sourceLocale: "en",
          totalUnits: 150,
          targets: [
            { locale: "de", translatedUnits: 98 },
            { locale: "fr", translatedUnits: 120 },
            { locale: "pt-BR", translatedUnits: 40 },
          ],
        },
        PROJECT_LOCALES,
        true,
      ),
    ],
  ]);
}

export const ReadyToUploadBilingual: Story = {
  args: {
    selectedFiles: [bilingualUploadFile],
    bilingualUploads: bilingualUploads(),
    onImportTranslations: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Bilingual · en-US → fr-FR")).toBeInTheDocument();
    await expect(
      canvas.getByRole("checkbox", { name: "Also import the fr-FR translations" }),
    ).toBeChecked();
    await expect(canvas.getByRole("button", { name: "Changed rows" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "Import translations" })).toBeInTheDocument();
  },
};

export const ReadyToUploadBilingualLocaleMissing: Story = {
  args: {
    selectedFiles: [bilingualUploadFile],
    bilingualUploads: bilingualUploads("fr-CA"),
    onImportTranslations: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/fr-CA isn't a target locale of this project/),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("checkbox", { name: /Also import/ })).toBeNull();
  },
};

export const ReadyToUploadBilingualWrongSource: Story = {
  args: {
    selectedFiles: [bilingualUploadFile],
    projectSourceLocale: "de-DE",
    bilingualUploads: new Map([
      [
        uploadKey(bilingualUploadFile),
        bilingualUploadOption(
          {
            format: "xliff",
            sourceLocale: "en-US",
            totalUnits: 150,
            targets: [{ locale: "fr-FR", translatedUnits: 142 }],
          },
          PROJECT_LOCALES,
          true,
          "de-DE",
        ),
      ],
    ]),
    onImportTranslations: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/source language is en-US, but this project translates from de-DE/),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("checkbox", { name: /Also import/ })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
  },
};

export const ReadyToUploadStringCatalog: Story = {
  args: {
    selectedFiles: [catalogUploadFile],
    bilingualUploads: catalogUploads(),
    onImportTranslations: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("String Catalog · en → 3 locales")).toBeInTheDocument();
    await expect(
      canvas.getByRole("checkbox", { name: "Also import translations for de-DE and fr-FR" }),
    ).toBeChecked();
    await expect(canvas.getByText(/de-DE 98 of 150, fr-FR 120 of 150/)).toBeInTheDocument();
    await expect(
      canvas.getByText(/pt-BR isn't a target locale, so it's skipped/),
    ).toBeInTheDocument();
  },
};

export const Uploading: Story = {
  args: {
    selectedFiles: selectedUploadFiles,
    isUploading: true,
  },
};

export const NativeFilesWithBranchFilter: Story = {
  args: {
    filesTree: storyFilesTree({
      files: projectFilesFixture,
      selectedSourcePath: selectedFile.sourcePath,
      onSelectSourcePath: () => undefined,
      organizationSlug: "acme",
      projectId: "project_website",
      highlightLocale: "fr-FR",
      showBranchFilter: true,
      allowAllBranches: false,
      selectedBranch: "main",
      branches: nativeProjectBranchesFixture,
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Branch")).toBeInTheDocument();
    await expect(canvas.getByRole("combobox")).toHaveTextContent("main");
    await expect(canvas.queryByText("All branches")).not.toBeInTheDocument();
  },
};

export const NativeFilesBranchSelected: Story = {
  render: (args) => {
    const [selectedBranch, setSelectedBranch] = useState<string | null>("feature-checkout");

    return (
      <ProjectFilesPageContentView
        {...args}
        selectedBranch={selectedBranch}
        filesTree={storyFilesTree({
          files: projectFilesFixture,
          selectedSourcePath: selectedFile.sourcePath,
          onSelectSourcePath: () => undefined,
          organizationSlug: "acme",
          projectId: "project_website",
          highlightLocale: "fr-FR",
          showBranchFilter: true,
          allowAllBranches: false,
          selectedBranch,
          onSelectBranch: setSelectedBranch,
          branches: nativeProjectBranchesFixture,
        })}
      />
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Branch")).toBeInTheDocument();
    await expect(canvas.getByRole("combobox")).toHaveTextContent("feature-checkout");
    await expect(canvas.queryByText("All branches")).not.toBeInTheDocument();
  },
};

export const ProviderFiles: Story = {
  args: {
    projectId: providerProjectId,
    isProviderProject: true,
    files: providerProjectFilesFixture,
    resolvedFiles: providerProjectFilesFixture,
    selectedSourcePath: selectedProviderFile.sourcePath,
    selectedFiles: [],
    filesTree: storyFilesTree({
      files: providerProjectFilesFixture,
      selectedSourcePath: selectedProviderFile.sourcePath,
      onSelectSourcePath: () => undefined,
      organizationSlug: "acme",
      projectId: providerProjectId,
      highlightLocale: "fr-FR",
      showBranchFilter: true,
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Branch")).toBeInTheDocument();
    await expect(canvas.getByRole("combobox")).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Open Editor" })).toBeNull();
  },
};

export const ProviderFilesBranchSelected: Story = {
  render: (args) => {
    const [selectedBranch, setSelectedBranch] = useState<string | null>("main");

    return (
      <ProjectFilesPageContentView
        {...args}
        selectedBranch={selectedBranch}
        filesTree={storyFilesTree({
          files: providerProjectFilesFixture,
          selectedSourcePath: selectedProviderFile.sourcePath,
          onSelectSourcePath: () => undefined,
          organizationSlug: "acme",
          projectId: providerProjectId,
          highlightLocale: "fr-FR",
          showBranchFilter: true,
          selectedBranch,
          onSelectBranch: setSelectedBranch,
        })}
      />
    );
  },
  args: {
    organizationSlug: "acme",
    projectId: providerProjectId,
    isProviderProject: true,
    files: providerProjectFilesFixture,
    resolvedFiles: providerProjectFilesFixture,
    selectedSourcePath: selectedProviderFile.sourcePath,
    highlightLocale: "fr-FR",
    selectedBranch: "main",
    selectedFiles: [],
    isUploading: false,
    isFilesLoading: false,
    isFilesFetching: false,
    onSelectSourcePath: () => undefined,
    onAddSelectedFiles: () => undefined,
    onRemoveSelectedFile: () => undefined,
    onUploadSelectedFiles: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Branch")).toBeInTheDocument();
    await expect(canvas.getByRole("combobox")).toHaveTextContent("Main (main)");
  },
};

export const LoadingFiles: Story = {
  args: {
    files: [],
    isFilesLoading: true,
    selectedSourcePath: null,
    filesTree: undefined,
  },
};

export const EmptyRepository: Story = {
  args: {
    files: [],
    selectedSourcePath: null,
    filesTree: storyFilesTree({
      files: [],
      selectedSourcePath: null,
      onSelectSourcePath: () => undefined,
      organizationSlug: "acme",
      projectId: "project_website",
      highlightLocale: null,
    }),
  },
};

export const LoadError: Story = {
  args: {
    files: [],
    filesError: new Error("The files API returned a 500."),
    selectedSourcePath: null,
    filesTree: undefined,
  },
};
