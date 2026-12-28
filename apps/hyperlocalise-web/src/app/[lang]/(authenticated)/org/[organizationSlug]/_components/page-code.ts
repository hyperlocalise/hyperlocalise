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
import { stripAppLocalePrefix } from "@/components/app-shell/navigation-config";
import { setPageCodeLoader } from "@/lib/navigation/page-code";

/** The content editor is the one page below another that opens early. */
export const FILE_EDITOR_SECTION = "files/content-editor";

type EditorComponent =
  typeof import("../projects/[projectId]/files/_components/project-file-content-editor-loading").ProjectFileContentEditorEarly;

let readyEditor: EditorComponent | null = null;

/**
 * The early editor when its code is here. A lazy component always waits a moment the first time, even
 * then, and the list of files can only travel to a page that shows at once.
 */
export const getReadyFileEditor = () => readyEditor;

/** The code of each page that `EarlyPage` can show. */
export const pageCode = {
  automations: () =>
    import("../automations/_components/automations-page-content").then((page) => ({
      default: page.AutomationsPageContent,
    })),
  dashboard: () =>
    import("../dashboard/_components/dashboard-page-content").then((page) => ({
      default: page.DashboardPageContent,
    })),
  dictionaries: () =>
    import("../dictionaries/_components/dictionaries-page-content").then((page) => ({
      default: page.DictionariesPageContent,
    })),
  glossaries: () =>
    import("../glossaries/_components/glossaries-page-content").then((page) => ({
      default: page.GlossariesPageContent,
    })),
  jobs: () =>
    import("../jobs/_components/jobs-page-content").then((page) => ({
      default: page.JobsPageContent,
    })),
  memories: () =>
    import("../translation-memories/_components/translation-memories-page-content").then(
      (page) => ({ default: page.TranslationMemoriesPageContent }),
    ),
  projects: () =>
    import("../projects/_components/projects-page-content").then((page) => ({
      default: page.ProjectsPageContent,
    })),
  qa: () =>
    import("../qa/_components/qa-workspace-page-content").then((page) => ({
      default: page.QaWorkspacePageContent,
    })),
  queries: () =>
    import("../issues/_components/issues-page-content").then((page) => ({
      default: page.IssuesPageContent,
    })),
  reports: () =>
    import("@/components/reports/reports-page").then((page) => ({ default: page.ReportsPage })),
  projectBranches: () =>
    import("../projects/[projectId]/branches/_components/project-branches-page-content").then(
      (page) => ({ default: page.ProjectBranchesPageContent }),
    ),
  projectFiles: () =>
    import("../projects/[projectId]/files/_components/project-files-page-content").then((page) => ({
      default: page.ProjectFilesPageContent,
    })),
  projectFileEditor: () =>
    import("../projects/[projectId]/files/_components/project-file-content-editor-loading").then(
      (page) => {
        readyEditor = page.ProjectFileContentEditorEarly;
        return { default: page.ProjectFileContentEditorEarly };
      },
    ),
  projectOverview: () =>
    import("../projects/[projectId]/_components/project-overview-page-content").then((page) => ({
      default: page.ProjectOverviewPageContent,
    })),
  projectQa: () =>
    import("../projects/[projectId]/qa/_components/qa-project-page-content").then((page) => ({
      default: page.QaProjectPageContent,
    })),
  projectQueries: () =>
    import("../projects/[projectId]/issue-sheet/_components/issue-sheet-page-content").then(
      (page) => ({ default: page.IssueSheetPageContent }),
    ),
  projectReleases: () =>
    import("../projects/[projectId]/releases/_components/releases-overview-page-content").then(
      (page) => ({ default: page.ReleasesOverviewPageContent }),
    ),
  projectScreenshots: () =>
    import("../projects/[projectId]/screenshots/_components/project-screenshots-page-content").then(
      (page) => ({ default: page.ProjectScreenshotsPageContent }),
    ),
  projectSync: () =>
    import("../projects/[projectId]/sync/_components/project-sync-page-content").then((page) => ({
      default: page.ProjectSyncPageContent,
    })),
};

const CODE_OF_PAGE: Record<string, () => Promise<unknown>> = {
  automations: () => pageCode.automations(),
  dashboard: () => pageCode.dashboard(),
  dictionaries: () => pageCode.dictionaries(),
  glossaries: () => pageCode.glossaries(),
  jobs: () => pageCode.jobs(),
  "translation-memories": () => pageCode.memories(),
  projects: () => pageCode.projects(),
  qa: () => pageCode.qa(),
  issues: () => pageCode.queries(),
  reports: () => pageCode.reports(),
  "my-jobs": () => pageCode.jobs(),
};

const CODE_OF_PROJECT_PAGE: Record<string, () => Promise<unknown>> = {
  automations: () => pageCode.automations(),
  jobs: () => pageCode.jobs(),
  reports: () => pageCode.reports(),
  branches: () => pageCode.projectBranches(),
  files: () => pageCode.projectFiles(),
  [FILE_EDITOR_SECTION]: () => pageCode.projectFileEditor(),
  "": () => pageCode.projectOverview(),
  qa: () => pageCode.projectQa(),
  "issue-sheet": () => pageCode.projectQueries(),
  releases: () => pageCode.projectReleases(),
  screenshots: () => pageCode.projectScreenshots(),
  sync: () => pageCode.projectSync(),
};

/** The parts of the address of an org page: `/en/org/acme/projects/p1/files`. */
export function readOrgPagePath(pathname: string) {
  const [, , organizationSlug, section = "", projectId, projectSection = "", ...rest] =
    stripAppLocalePrefix(pathname).replace(/\/$/, "").split("/");
  const deeper = [projectSection, ...rest].join("/");
  if (section === "projects" && deeper === FILE_EDITOR_SECTION) {
    return { organizationSlug, section, projectId, projectSection: deeper, isDeeper: false };
  }
  return { organizationSlug, section, projectId, projectSection, isDeeper: rest.length > 0 };
}

setPageCodeLoader((href) => {
  const [pathname = ""] = href.split(/[?#]/, 1);
  const { section, projectId, projectSection, isDeeper } = readOrgPagePath(pathname);
  if (isDeeper || (projectId !== undefined && section !== "projects")) return;
  const load =
    projectId === undefined ? CODE_OF_PAGE[section] : CODE_OF_PROJECT_PAGE[projectSection];
  // The page itself asks for the same code again if this fails.
  load?.().catch(() => {});
});
