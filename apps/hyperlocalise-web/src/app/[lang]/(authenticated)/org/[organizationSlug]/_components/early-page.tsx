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
import { ErrorBoundary } from "react-error-boundary";

import { useAppShellRole } from "@/components/app-shell/store/app-shell-role-context";
import { useAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { InertPageActions } from "@/components/ui/page-actions";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";

import { resolveReleasesAccess } from "../projects/[projectId]/releases/_components/releases-access";
import { pageAccess } from "./page-access";
import {
  FILE_EDITOR_ROUTE,
  FILES_ROUTE,
  getReadyFileEditor,
  pageCode,
  readOrgPageAddress,
  type OrgPageAddress,
  type PageRoute,
} from "./page-code";

const Automations = lazy(pageCode.automations);
const Dashboard = lazy(pageCode.dashboard);
const Dictionaries = lazy(pageCode.dictionaries);
const Dictionary = lazy(pageCode.dictionary);
const Glossaries = lazy(pageCode.glossaries);
const Glossary = lazy(pageCode.glossary);
const Jobs = lazy(pageCode.jobs);
const Memories = lazy(pageCode.memories);
const Memory = lazy(pageCode.memory);
const Projects = lazy(pageCode.projects);
const Qa = lazy(pageCode.qa);
const Queries = lazy(pageCode.queries);
const Query = lazy(pageCode.query);
const Reports = lazy(pageCode.reports);
const ProjectBranches = lazy(pageCode.projectBranches);
const ProjectFiles = lazy(pageCode.projectFiles);
const ProjectFileEditor = lazy(pageCode.projectFileEditor);
const ProjectJob = lazy(pageCode.projectJob);
const ProjectOverview = lazy(pageCode.projectOverview);
const ProjectQa = lazy(pageCode.projectQa);
const ProjectQueries = lazy(pageCode.projectQueries);
const ProjectReleases = lazy(pageCode.projectReleases);
const ProjectScreenshots = lazy(pageCode.projectScreenshots);
const ProjectSettings = lazy(pageCode.projectSettings);
const ProjectSync = lazy(pageCode.projectSync);
const ApiKeys = lazy(pageCode.settingsApiKeys);
const CustomFields = lazy(pageCode.settingsCustomFields);
const Members = lazy(pageCode.settingsMembers);
const Teams = lazy(pageCode.settingsTeams);

type Workspace = {
  role: OrganizationMembershipRole;
  userId: string;
  plan: WorkspaceFeatureFlagState;
};

type PageInput = Workspace & {
  organizationSlug: string;
  project: { organizationSlug: string; projectId: string };
  /** The one thing that the page shows, such as a glossary. */
  id: string;
};

type Pages = Partial<Record<PageRoute, (input: PageInput) => ReactNode>>;

const PAGES: Pages = {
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
  "dictionaries/[id]": ({ organizationSlug, id, role }) => (
    <Dictionary
      organizationSlug={organizationSlug}
      dictionaryId={id}
      {...pageAccess.dictionary(role)}
    />
  ),
  glossaries: ({ organizationSlug, role }) => (
    <Glossaries organizationSlug={organizationSlug} {...pageAccess.glossaries(role)} />
  ),
  "glossaries/[id]": ({ organizationSlug, id, role }) => (
    <Glossary organizationSlug={organizationSlug} glossaryId={id} {...pageAccess.glossary(role)} />
  ),
  issues: ({ organizationSlug, role, plan }) =>
    plan.queriesBoard ? (
      <Queries organizationSlug={organizationSlug} {...pageAccess.queries(role)} />
    ) : null,
  "issues/[id]": ({ organizationSlug, id, role, plan }) =>
    plan.queriesBoard ? (
      <Query
        organizationSlug={organizationSlug}
        issueId={id}
        detailScope="organization"
        {...pageAccess.query(role)}
      />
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
  "translation-memories/[id]": ({ organizationSlug, id, role }) => (
    <Memory organizationSlug={organizationSlug} memoryId={id} {...pageAccess.memory(role)} />
  ),
  "settings/api-keys": ({ organizationSlug, role }) => (
    <ApiKeys organizationSlug={organizationSlug} {...pageAccess.settingsApiKeys(role)} />
  ),
  "settings/custom-fields": ({ organizationSlug, role }) => (
    <CustomFields organizationSlug={organizationSlug} {...pageAccess.settingsCustomFields(role)} />
  ),
  "settings/teams": ({ organizationSlug, role }) => (
    <Teams organizationSlug={organizationSlug} {...pageAccess.settingsTeams(role)} />
  ),
  "projects/[projectId]": ({ project, role }) => (
    <ProjectOverview {...project} {...pageAccess.projectOverview(role)} />
  ),
  "projects/[projectId]/automations": ({ project, plan }) =>
    plan.automations ? <Automations {...project} /> : null,
  "projects/[projectId]/branches": ({ project, role }) => (
    <ProjectBranches {...project} {...pageAccess.projectBranches(role)} />
  ),
  [FILES_ROUTE]: ({ project, role }) => (
    <ProjectFiles {...project} {...pageAccess.projectFiles(role)} />
  ),
  [FILE_EDITOR_ROUTE]: ({ project }) => {
    const Editor = getReadyFileEditor() ?? ProjectFileEditor;
    return <Editor {...project} />;
  },
  "projects/[projectId]/issue-sheet": ({ project, role, plan }) =>
    plan.queriesBoard ? <ProjectQueries {...project} {...pageAccess.projectQueries(role)} /> : null,
  "projects/[projectId]/issue-sheet/[id]": ({ project, id, role }) => (
    <Query {...project} issueId={id} {...pageAccess.query(role)} />
  ),
  "projects/[projectId]/jobs": ({ project }) => <Jobs {...project} />,
  "projects/[projectId]/qa": ({ project, role }) => (
    <ProjectQa {...project} {...pageAccess.qa(role)} />
  ),
  "projects/[projectId]/releases": ({ project, role }) => (
    <ProjectReleases
      {...project}
      access={resolveReleasesAccess({ projectId: project.projectId, role })}
    />
  ),
  "projects/[projectId]/reports": ({ project }) => <Reports {...project} />,
  "projects/[projectId]/screenshots": ({ project }) => <ProjectScreenshots {...project} />,
  "projects/[projectId]/settings": ({ project, role }) => (
    <ProjectSettings {...project} {...pageAccess.projectSettings(role)} />
  ),
  "projects/[projectId]/sync": ({ project, role }) => (
    <ProjectSync {...project} {...pageAccess.projectSync(role)} />
  ),
};

/**
 * Pages that need more from the server than the role and the plan, so they never show early. They
 * are only here for `PageAhead`, which asks for their data and shows nothing.
 */
const PAGES_ASKED_FOR_ONLY: Pages = {
  "projects/[projectId]/jobs/[id]": ({ project, id }) => (
    <ProjectJob {...project} jobId={id} canEditJobFields={false} />
  ),
  "settings/members": ({ organizationSlug }) => (
    <Members organizationSlug={organizationSlug} organizationName="" isOnlyWorkspace={false} />
  ),
};

/**
 * Whether an address is of another TMS: `ext:crowdin:1`, `crowdin:glossary:42`. Those are slow to
 * read, count against that system's limits, and some of their pages lead elsewhere.
 */
const isOfAnotherTms = ({ projectId, id }: OrgPageAddress) =>
  projectId.includes(":") || id.includes(":");

function pageIn(pages: Pages, pathname: string, workspace: Workspace): ReactNode {
  const address = readOrgPageAddress(pathname);
  if (!address || isOfAnotherTms(address)) return null;
  const { organizationSlug, projectId, id, route } = address;
  const project = { organizationSlug, projectId };
  return pages[route]?.({ ...workspace, organizationSlug, project, id });
}

/**
 * The page of an address before the server has answered: the same component that `page.tsx` renders,
 * with what the browser already knows about the person. So people see one loading state, the page's
 * own, and the page asks for its data while the server still checks who they are. go-svc checks each
 * request for data itself.
 *
 * `null` for a page that is not here, such as one that needs more from the server than the role and
 * the plan. To add one, take what the role may do from `pageAccess`.
 */
export function earlyPageOf(pathname: string, workspace: Workspace): ReactNode {
  return pageIn(PAGES, pathname, workspace);
}

/** The page of an address for `PageAhead`, which only finds out what data the page asks for. */
export function pageAheadOf(pathname: string, workspace: Workspace): ReactNode {
  return earlyPageOf(pathname, workspace) ?? pageIn(PAGES_ASKED_FOR_ONLY, pathname, workspace);
}

/** What the browser knows about someone with a role. A vendor has none, nor the stores read here. */
export function useWorkspaceOf(role: OrganizationMembershipRole): Workspace {
  const plan = useAppShellStore().workspaceFeatureFlags;
  const userId = useAppShellSession().currentUser.id ?? "";
  return { role, plan, userId };
}

/** Say which file, language and branch are shown, and open nothing. */
const PLACE_PARAMETERS = new Set(["sourcePath", "locale", "branch"]);

/** Some parameters open a dialog once and are then taken off, so they are left for the page. */
function isPlainAddress(pathname: string, searchParams: URLSearchParams) {
  if (searchParams.size === 0) return true;
  const route = readOrgPageAddress(pathname)?.route;
  if (route === FILE_EDITOR_ROUTE) return true;
  return (
    route === FILES_ROUTE && [...searchParams.keys()].every((key) => PLACE_PARAMETERS.has(key))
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
  const page = earlyPageOf(pathname, useWorkspaceOf(role));
  if (!page) return fallback;
  return (
    // The page renders anew once the server has answered, so a dialog opened here would be lost.
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- No box of its own, so the page keeps its layout.
    <div className="contents" inert>
      <InertPageActions>
        {/* A lazy component keeps the error of code that didn't load, also when only `PageAhead`
            asked for it. The page from the server loads its own code, so wait for that. */}
        <ErrorBoundary fallback={fallback} resetKeys={[pathname]}>
          <Suspense fallback={fallback}>{page}</Suspense>
        </ErrorBoundary>
      </InertPageActions>
    </div>
  );
}
