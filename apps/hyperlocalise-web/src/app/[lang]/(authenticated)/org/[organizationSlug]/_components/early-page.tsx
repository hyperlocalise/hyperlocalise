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
import { usePathname, useSearchParams } from "next/navigation";
import { lazy, Suspense, useState, useSyncExternalStore, type ReactNode } from "react";

import { useAppShellRole } from "@/components/app-shell/store/app-shell-role-context";
import { useAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { InertPageActions } from "@/components/ui/page-actions";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { resolveReleasesAccess } from "../projects/[projectId]/releases/_components/releases-access";
import { pageAccess } from "./page-access";
import { FILE_EDITOR_SECTION, getReadyFileEditor, pageCode, readOrgPagePath } from "./page-code";

const Automations = lazy(pageCode.automations);
const Dashboard = lazy(pageCode.dashboard);
const Dictionaries = lazy(pageCode.dictionaries);
const Glossaries = lazy(pageCode.glossaries);
const Jobs = lazy(pageCode.jobs);
const Memories = lazy(pageCode.memories);
const Projects = lazy(pageCode.projects);
const Qa = lazy(pageCode.qa);
const Queries = lazy(pageCode.queries);
const Reports = lazy(pageCode.reports);
const ProjectBranches = lazy(pageCode.projectBranches);
const ProjectFiles = lazy(pageCode.projectFiles);
const ProjectFileEditor = lazy(pageCode.projectFileEditor);
const ProjectOverview = lazy(pageCode.projectOverview);
const ProjectQa = lazy(pageCode.projectQa);
const ProjectQueries = lazy(pageCode.projectQueries);
const ProjectReleases = lazy(pageCode.projectReleases);
const ProjectScreenshots = lazy(pageCode.projectScreenshots);
const ProjectSync = lazy(pageCode.projectSync);

type Workspace = {
  organizationSlug: string;
  role: OrganizationMembershipRole;
  userId: string;
  plan: WorkspaceFeatureFlagState;
};

/** The workspace's own pages, by the last part of their address. */
const PAGES: Record<string, (workspace: Workspace) => ReactNode> = {
  automations: ({ organizationSlug, plan }) =>
    plan.automations ? <Automations organizationSlug={organizationSlug} /> : null,
  dashboard: ({ organizationSlug, userId, role, plan }) => (
    <Dashboard
      organizationSlug={organizationSlug}
      userId={userId}
      automationsEnabled={plan.automations && pageAccess.dashboard(role).canManageJobs}
      queriesEnabled={plan.queriesBoard}
      viewer={pageAccess.dashboard(role)}
    />
  ),
  dictionaries: ({ organizationSlug, role }) => (
    <Dictionaries organizationSlug={organizationSlug} {...pageAccess.dictionaries(role)} />
  ),
  glossaries: ({ organizationSlug, role }) => (
    <Glossaries organizationSlug={organizationSlug} {...pageAccess.glossaries(role)} />
  ),
  issues: ({ organizationSlug, role, plan }) =>
    plan.queriesBoard ? (
      <Queries organizationSlug={organizationSlug} {...pageAccess.queries(role)} />
    ) : null,
  jobs: ({ organizationSlug }) => <Jobs organizationSlug={organizationSlug} />,
  "my-jobs": ({ organizationSlug }) => (
    <Jobs organizationSlug={organizationSlug} scope="personal" />
  ),
  projects: ({ organizationSlug, role }) => (
    <Projects organizationSlug={organizationSlug} {...pageAccess.projects(role)} />
  ),
  qa: ({ organizationSlug, role }) => (
    <Qa organizationSlug={organizationSlug} {...pageAccess.qa(role)} />
  ),
  reports: ({ organizationSlug }) => <Reports organizationSlug={organizationSlug} />,
  "translation-memories": ({ organizationSlug, role }) => (
    <Memories organizationSlug={organizationSlug} {...pageAccess.memories(role)} />
  ),
};

/** The pages of one project, by the last part of their address. The overview has none. */
const PROJECT_PAGES: Record<
  string,
  (workspace: Workspace & { project: { organizationSlug: string; projectId: string } }) => ReactNode
> = {
  "": ({ project, role }) => <ProjectOverview {...project} {...pageAccess.projectOverview(role)} />,
  automations: ({ project, plan }) => (plan.automations ? <Automations {...project} /> : null),
  branches: ({ project, role }) => (
    <ProjectBranches {...project} {...pageAccess.projectBranches(role)} />
  ),
  [FILE_EDITOR_SECTION]: ({ project }) => {
    const Editor = getReadyFileEditor() ?? ProjectFileEditor;
    return <Editor {...project} />;
  },
  files: ({ project, role }) => <ProjectFiles {...project} {...pageAccess.projectFiles(role)} />,
  "issue-sheet": ({ project, role, plan }) =>
    plan.queriesBoard ? <ProjectQueries {...project} {...pageAccess.projectQueries(role)} /> : null,
  jobs: ({ project }) => <Jobs {...project} />,
  qa: ({ project, role }) => <ProjectQa {...project} {...pageAccess.qa(role)} />,
  releases: ({ project, role }) => (
    <ProjectReleases
      {...project}
      access={resolveReleasesAccess({ projectId: project.projectId, role })}
    />
  ),
  reports: ({ project }) => <Reports {...project} />,
  screenshots: ({ project }) => <ProjectScreenshots {...project} />,
  sync: ({ project, role }) => <ProjectSync {...project} {...pageAccess.projectSync(role)} />,
};

/**
 * The page of an address before the server has answered: the same component that `page.tsx` renders,
 * with what the browser already knows about the person. So people see one loading state, the page's
 * own, and the page asks for its data while the server still checks who they are. go-svc checks each
 * request for data itself.
 *
 * `null` for a page that is not here, such as one that needs more from the server than the role and
 * the plan. To add one, take what the role may do from `pageAccess`.
 */
export function earlyPageOf(
  pathname: string,
  workspace: Omit<Workspace, "organizationSlug">,
): ReactNode {
  const {
    organizationSlug,
    section,
    projectId: projectSegment,
    projectSection,
    isDeeper,
  } = readOrgPagePath(pathname);
  if (!organizationSlug || isDeeper) return null;
  if (projectSegment === undefined) return PAGES[section]?.({ ...workspace, organizationSlug });

  const projectId = decodeURIComponent(projectSegment);
  // A project of another TMS is slow to read, and some of its pages lead elsewhere.
  if (section !== "projects" || parseProviderProjectId(projectId)) return null;
  return PROJECT_PAGES[projectSection]?.({
    ...workspace,
    organizationSlug,
    project: { organizationSlug, projectId },
  });
}

/** Say which file, language and branch are shown, and open nothing. */
const PLACE_PARAMETERS = new Set(["sourcePath", "locale", "branch"]);

/** Some parameters open a dialog once and are then taken off, so they are left for the page. */
function isPlainAddress(pathname: string, searchParams: URLSearchParams) {
  if (searchParams.size === 0) return true;
  const { projectId, projectSection } = readOrgPagePath(pathname);
  if (projectId === undefined) return false;
  if (projectSection === FILE_EDITOR_SECTION) return true;
  return (
    projectSection === "files" && [...searchParams.keys()].every((key) => PLACE_PARAMETERS.has(key))
  );
}

const subscribeToNothing = () => () => {};

/**
 * Whether this part was in the HTML from the server. The page follows in the same answer then, so an
 * early page would only be a second copy of it.
 */
function useIsFromServer() {
  const isInBrowser = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  return useState(!isInBrowser)[0];
}

/**
 * Shows the early page of the address when someone moves to it inside the app. Shows `fallback` when
 * there is none, while its code loads, and when the app itself is opened.
 */
export function EarlyPage({ fallback }: { fallback: ReactNode }) {
  const isFromServer = useIsFromServer();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hasParameters = !isPlainAddress(pathname, searchParams);
  const role = useAppShellRole();
  if (isFromServer || !role || hasParameters) return fallback;
  return <EarlyPageOfRole pathname={pathname} role={role} fallback={fallback} />;
}

function EarlyPageOfRole({
  pathname,
  role,
  fallback,
}: {
  pathname: string;
  role: OrganizationMembershipRole;
  fallback: ReactNode;
}) {
  const plan = useAppShellStore().workspaceFeatureFlags;
  const userId = useAppShellSession().currentUser.id ?? "";
  const page = earlyPageOf(pathname, { role, plan, userId });
  if (!page) return fallback;
  return (
    // The page renders anew once the server has answered, so a dialog opened here would be lost.
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- No box of its own, so the page keeps its layout.
    <div className="contents" inert>
      <InertPageActions>
        <Suspense fallback={fallback}>{page}</Suspense>
      </InertPageActions>
    </div>
  );
}
