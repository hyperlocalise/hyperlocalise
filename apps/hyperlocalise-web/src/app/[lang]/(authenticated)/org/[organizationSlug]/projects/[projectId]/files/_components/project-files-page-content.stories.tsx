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
import { useState, type ReactNode } from "react";
import { expect, waitFor } from "storybook/test";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { DoneMark } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { SelectionResultNotice } from "@/components/ui/selection-result";
import { TypographyP } from "@/components/ui/typography";

import { ProjectSectionTitle } from "../../_components/project-page-shell";
import { ProjectFilesBranchFilterView } from "./project-files-branch-filter-view";
import { bilingualUploadOption, ProjectFilesPageContentView } from "./project-files-page-content";
import {
  projectFilesSample,
  TYPICAL_FILES,
} from "@/packages/files/browsing-files/project-files-samples.fixture";
import { ProjectFilesTable } from "@/packages/files/browsing-files/project-files-table";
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

const fileProgress = projectFilesSample(TYPICAL_FILES).fileProgress;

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
  uploadedMark,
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
  fileActions?: Parameters<typeof ProjectFilesTable>[0]["fileActions"];
  uploadedMark?: ReactNode;
}) {
  return () => (
    <>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="min-w-0">
          <Row spacing="1u" spacingY="0" alignY="center" wrap="wrap" constrainChildren={false}>
            <ProjectSectionTitle>Project files</ProjectSectionTitle>
            {uploadedMark}
          </Row>
          <Box paddingTop="0.25u">
            <TypographyP size="small" tone="subtle">
              {files.length} file{files.length === 1 ? "" : "s"}
            </TypographyP>
          </Box>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <LocaleMenu
            name="Language of the work left"
            value="fr-FR"
            locales={["fr-FR", "de-DE"]}
            onValueChange={() => undefined}
            showCaret
          />
          {showBranchFilter ? (
            <ProjectFilesBranchFilterView
              allowAllBranches={allowAllBranches}
              branches={branches}
              selectedBranch={selectedBranch}
              onSelectedBranchChange={onSelectBranch ?? (() => undefined)}
            />
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 p-2">
        <ProjectFilesTable
          files={files}
          fileProgress={fileProgress}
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
    await expect(await canvas.findByRole("heading", { name: "Files" })).toBeInTheDocument();
    await expect(await canvas.findByRole("heading", { name: "Project files" })).toBeInTheDocument();
    await expect(await canvas.findByText("3 files")).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Open Editor" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Translate with agent" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Import translations" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Download" })).toBeNull();
    await waitFor(() => {
      // The tree draws its rows in its own shadow root.
      void expect(
        canvasElement.querySelector("file-tree-container")?.shadowRoot?.textContent,
      ).toContain("pricing");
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

/** Some files uploaded. The others are still in the list, with why. */
export const UploadedInPart: Story = {
  args: {
    selectedFiles: selectedUploadFiles,
    uploadResult: (
      <SelectionResultNotice
        result={{
          title: "2 files uploaded",
          reasons: [
            "Couldn't upload marketing/new-checkout.json: The file is not valid JSON. Line 12 has a comma too many.",
          ],
        }}
        onDismiss={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 files uploaded")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeEnabled();
  },
};

export const UploadFailed: Story = {
  args: {
    selectedFiles: selectedUploadFiles,
    uploadResult: (
      <FailureNotice
        title="Couldn't upload marketing/new-checkout.json: The file is empty"
        onDismiss={() => undefined}
      />
    ),
  },
};

export const Uploaded: Story = {
  args: {
    filesTree: storyFilesTree({
      files: projectFilesFixture,
      selectedSourcePath: selectedFile.sourcePath,
      onSelectSourcePath: () => undefined,
      organizationSlug: "acme",
      projectId: "project_website",
      highlightLocale: "fr-FR",
      showBranchFilter: true,
      uploadedMark: <DoneMark>8 files uploaded</DoneMark>,
    }),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("8 files uploaded")).toBeVisible());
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
    await expect(await canvas.findByText(/^Bilingual ·/)).toBeInTheDocument();
    await expect(
      await canvas.findByRole("checkbox", { name: /^Also import the French/ }),
    ).toBeChecked();
    await expect(await canvas.findByRole("combobox", { name: "Approve" })).toHaveTextContent(
      "None",
    );
    await expect(
      await canvas.findByRole("button", { name: "Import translations" }),
    ).toBeInTheDocument();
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
    wrongSourceLocales: new Map([[uploadKey(bilingualUploadFile), "en-US"]]),
    onImportTranslations: () => undefined,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/source language is .*, but this project translates from/),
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
    await expect(canvas.getByText(/^String Catalog · .*→ 3 locales$/)).toBeInTheDocument();
    await expect(
      canvas.getByRole("checkbox", { name: /^Also import translations for German.*French/ }),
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
    uploadProgress: { completed: 1, total: selectedUploadFiles.length },
    onStopUpload: () => undefined,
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
