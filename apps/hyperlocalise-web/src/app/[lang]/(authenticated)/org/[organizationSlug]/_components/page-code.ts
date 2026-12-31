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
import { addPageLoader } from "@/lib/navigation/page-ahead";

export const FILES_ROUTE = "projects/[projectId]/files";
export const FILE_EDITOR_ROUTE = "projects/[projectId]/files/content-editor";

type EditorComponent =
  typeof import("../projects/[projectId]/files/_components/project-file-content-editor-loading").ProjectFileContentEditorEarly;

let readyEditor: EditorComponent | null = null;

/**
 * The early editor when its code is here. A lazy component always waits a moment the first time, even
 * then, and the list of files can only travel to a page that shows at once.
 */
export const getReadyFileEditor = () => readyEditor;

/** The code of each page that can be loaded before someone opens it. */
export const pageCode = {
  automation: () =>
    import("../automations/_components/automation-detail-page-content").then((page) => ({
      default: page.AutomationDetailPageContent,
    })),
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
  dictionary: () =>
    import("../dictionaries/[dictionaryId]/_components/dictionary-detail-page-content").then(
      (page) => ({ default: page.DictionaryDetailPageContent }),
    ),
  glossaries: () =>
    import("../glossaries/_components/glossaries-page-content").then((page) => ({
      default: page.GlossariesPageContent,
    })),
  glossary: () =>
    import("../glossaries/[glossaryId]/_components/glossary-detail-page").then((page) => ({
      default: page.GlossaryDetailPage,
    })),
  jobs: () =>
    import("../jobs/_components/jobs-page-content").then((page) => ({
      default: page.JobsPageContent,
    })),
  memories: () =>
    import("../translation-memories/_components/translation-memories-page-content").then(
      (page) => ({ default: page.TranslationMemoriesPageContent }),
    ),
  memory: () =>
    import("../translation-memories/[memoryId]/_components/translation-memory-detail-page-content").then(
      (page) => ({ default: page.TranslationMemoryDetailPageContent }),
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
  query: () =>
    import("../projects/[projectId]/issue-sheet/[issueId]/_components/issue-detail-page-content").then(
      (page) => ({ default: page.IssueDetailPageContent }),
    ),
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
  projectJob: () =>
    import("../projects/[projectId]/jobs/[jobId]/_components/job-detail-page-content").then(
      (page) => ({ default: page.JobDetailPageContent }),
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
  projectSettings: () =>
    import("../projects/[projectId]/settings/_components/project-settings-page-content").then(
      (page) => ({ default: page.ProjectSettingsPageContent }),
    ),
  projectSync: () =>
    import("../projects/[projectId]/sync/_components/project-sync-page-content").then((page) => ({
      default: page.ProjectSyncPageContent,
    })),
  settingsApiKeys: () =>
    import("../settings/_components/api-keys-page-content").then((page) => ({
      default: page.ApiKeySettingsPageContent,
    })),
  settingsBilling: () =>
    import("../settings/billing/_components/billing-settings-content").then((page) => ({
      default: page.BillingSettingsPageContent,
    })),
  settingsCustomFields: () =>
    import("../settings/_components/custom-fields-page-content").then((page) => ({
      default: page.CustomFieldsPageContent,
    })),
  settingsMembers: () =>
    import("../settings/_components/members-page-content").then((page) => ({
      default: page.MembersPageContent,
    })),
  settingsTeams: () =>
    import("../settings/teams/_components/teams-page-content").then((page) => ({
      default: page.TeamsPageContent,
    })),
};

/** The pages by their route. One not listed loads once it opens, like any page of Next.js. */
const CODE_OF_ROUTE = {
  automations: "automations",
  "automations/[id]": "automation",
  dashboard: "dashboard",
  dictionaries: "dictionaries",
  "dictionaries/[id]": "dictionary",
  glossaries: "glossaries",
  "glossaries/[id]": "glossary",
  issues: "queries",
  "issues/[id]": "query",
  jobs: "jobs",
  "my-jobs": "jobs",
  projects: "projects",
  qa: "qa",
  reports: "reports",
  "translation-memories": "memories",
  "translation-memories/[id]": "memory",
  "settings/api-keys": "settingsApiKeys",
  "settings/billing": "settingsBilling",
  "settings/custom-fields": "settingsCustomFields",
  "settings/members": "settingsMembers",
  "settings/teams": "settingsTeams",
  "projects/[projectId]": "projectOverview",
  "projects/[projectId]/automations": "automations",
  "projects/[projectId]/branches": "projectBranches",
  [FILES_ROUTE]: "projectFiles",
  [FILE_EDITOR_ROUTE]: "projectFileEditor",
  "projects/[projectId]/issue-sheet": "projectQueries",
  "projects/[projectId]/issue-sheet/[id]": "query",
  "projects/[projectId]/jobs": "jobs",
  "projects/[projectId]/jobs/[id]": "projectJob",
  "projects/[projectId]/qa": "projectQa",
  "projects/[projectId]/releases": "projectReleases",
  "projects/[projectId]/reports": "reports",
  "projects/[projectId]/screenshots": "projectScreenshots",
  "projects/[projectId]/settings": "projectSettings",
  "projects/[projectId]/sync": "projectSync",
} as const satisfies Record<string, keyof typeof pageCode>;

export type PageRoute = keyof typeof CODE_OF_ROUTE;

/** Pages for adding something, whose addresses look like those of one thing. */
const NOT_AN_ID = new Set(["new", "create"]);

const isPageRoute = (route: string): route is PageRoute => Object.hasOwn(CODE_OF_ROUTE, route);

export type OrgPageAddress = {
  organizationSlug: string;
  route: PageRoute;
  /** The project, for a page inside one. */
  projectId: string;
  /** The one thing that the page shows, such as a glossary. */
  id: string;
};

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Which listed page an address leads to: `/en/org/acme/glossaries/g1` is `glossaries/[id]`. `null`
 * for a page that is not listed.
 */
export function readOrgPageAddress(pathname: string): OrgPageAddress | null {
  const [, , organizationSlug, ...segments] = stripAppLocalePrefix(pathname)
    .replace(/\/$/, "")
    .split("/");
  if (!organizationSlug) return null;
  let projectId = "";
  if (segments[0] === "projects" && segments[1]) {
    projectId = decodeSegment(segments[1]);
    segments[1] = "[projectId]";
  }
  const route = segments.join("/");
  if (isPageRoute(route)) return { organizationSlug, route, projectId, id: "" };

  const id = decodeSegment(segments.pop() ?? "");
  if (!id || NOT_AN_ID.has(id)) return null;
  const routeOfOne = [...segments, "[id]"].join("/");
  return isPageRoute(routeOfOne) ? { organizationSlug, route: routeOfOne, projectId, id } : null;
}

addPageLoader((href) => {
  const [pathname = ""] = href.split(/[?#]/, 1);
  const address = readOrgPageAddress(pathname);
  // The page itself asks for the same code again if this fails.
  if (address) pageCode[CODE_OF_ROUTE[address.route]]().catch(() => {});
});

/** How long a page gets to load its own things before the code of other pages follows. */
const QUIET_MS = 2_000;

/**
 * The order in which code loads while nothing else happens: the lists, what they open, then the
 * pages of a project. Settings and the editor wait until someone points at them.
 */
const WHILE_IDLE = [
  "projects",
  "jobs",
  "queries",
  "dashboard",
  "glossaries",
  "memories",
  "projectOverview",
  "projectFiles",
  "projectJob",
  "query",
  "glossary",
  "memory",
  "automations",
  "qa",
  "reports",
  "dictionaries",
  "dictionary",
  "projectQa",
  "projectReleases",
  "projectSettings",
] as const satisfies readonly (keyof typeof pageCode)[];

const whenIdle = (run: () => void) =>
  // Safari does not have it.
  typeof window.requestIdleCallback === "function"
    ? void window.requestIdleCallback(run)
    : void setTimeout(run, 200);

/** An arrow and a double line, one from each font file that holds symbols. */
const SYMBOLS = "\u2192\u2016";

/**
 * Loads the font files for symbols. The first page with an arrow or a key sign needs them, and the
 * browser holds back the fade to that page, and so the page, until they are here.
 */
function loadSymbolFonts() {
  const { fontFamily } = getComputedStyle(document.body);
  document.fonts?.load(`1rem ${fontFamily}`, SYMBOLS).catch(() => {});
}

/**
 * Loads the code of the main pages, one after another, while the browser has nothing else to do.
 * They are files that the browser keeps, so this asks nothing of our servers. Without it, the first
 * visit to a page loads its code before it can ask for its data. Returns a function that stops it.
 */
export function loadPageCodeWhileIdle() {
  let isStopped = false;
  const loadFrom = (index: number) => {
    const page = WHILE_IDLE[index];
    if (isStopped || !page) return;
    const next = () => whenIdle(() => loadFrom(index + 1));
    pageCode[page]().then(next, next);
  };
  const timer = setTimeout(() => {
    loadSymbolFonts();
    whenIdle(() => loadFrom(0));
  }, QUIET_MS);
  return () => {
    isStopped = true;
    clearTimeout(timer);
  };
}
