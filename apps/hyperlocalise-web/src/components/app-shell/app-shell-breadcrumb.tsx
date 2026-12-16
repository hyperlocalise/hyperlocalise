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
import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import type { GlossaryResponse } from "@/api/routes/glossary/glossary.schema";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import { parseLiveProviderGlossaryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { cn } from "@/lib/primitives/cn";
import { useProjectPageQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-page-shell";

import {
  getAppShellBreadcrumbs,
  type AppShellBreadcrumb as AppShellBreadcrumbItem,
} from "./app-shell-title";
import { DomainBreadcrumbSelector } from "./domain-breadcrumb-selector";
import { OrgNavLink } from "./org-nav-link";
import {
  buildOrganizationPath,
  buildProjectPath,
  parseDomainRoute,
  parseGlossaryRoute,
  parseGuidelineRoute,
  parseProjectRoute,
  parseTeamRoute,
  parseTranslationMemoryRoute,
} from "./navigation-config";
import { ProjectBreadcrumbSelector } from "./project-breadcrumb-selector";
import { useAppShellStore } from "./store/app-shell-store-context";
import { TeamBreadcrumbSelector } from "./team-breadcrumb-selector";

type AppShellBreadcrumbProps = {
  organizationSlug: string;
};

type SelectorCrumbKind = "project" | "team" | "domain";

function sameBreadcrumbHref(left: string | undefined, right: string | undefined) {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  try {
    return decodeURIComponent(left) === decodeURIComponent(right);
  } catch {
    return false;
  }
}

function isProjectBreadcrumbCrumb(
  crumb: AppShellBreadcrumbItem,
  index: number,
  breadcrumbs: readonly AppShellBreadcrumbItem[],
  organizationSlug: string,
  projectId: string,
) {
  if (breadcrumbs.length < 2) {
    return false;
  }

  const projectHref = buildProjectPath(organizationSlug, projectId);
  return (
    sameBreadcrumbHref(crumb.href, projectHref) ||
    (index === 1 &&
      crumb.href === undefined &&
      breadcrumbs[0]?.href === buildOrganizationPath(organizationSlug, "projects"))
  );
}

function isTeamBreadcrumbCrumb(
  crumb: AppShellBreadcrumbItem,
  index: number,
  breadcrumbs: readonly AppShellBreadcrumbItem[],
  organizationSlug: string,
) {
  if (index !== 2 || breadcrumbs.length !== 3 || crumb.href) {
    return false;
  }

  return breadcrumbs[1]?.href === buildOrganizationPath(organizationSlug, "settings/teams");
}

function isDomainBreadcrumbCrumb(
  crumb: AppShellBreadcrumbItem,
  index: number,
  breadcrumbs: readonly AppShellBreadcrumbItem[],
  organizationSlug: string,
) {
  if (index !== 1 || breadcrumbs.length < 2 || breadcrumbs.length > 3) {
    return false;
  }

  if (breadcrumbs[0]?.href !== buildOrganizationPath(organizationSlug, "domains")) {
    return false;
  }

  if (breadcrumbs.length === 2) {
    return !crumb.href;
  }

  return Boolean(crumb.href);
}

function resolveSelectorCrumbKind(
  crumb: AppShellBreadcrumbItem,
  index: number,
  breadcrumbs: readonly AppShellBreadcrumbItem[],
  organizationSlug: string,
  projectRoute: ReturnType<typeof parseProjectRoute>,
  teamRoute: ReturnType<typeof parseTeamRoute>,
  domainRoute: ReturnType<typeof parseDomainRoute>,
): SelectorCrumbKind | null {
  if (
    projectRoute?.projectId &&
    isProjectBreadcrumbCrumb(crumb, index, breadcrumbs, organizationSlug, projectRoute.projectId)
  ) {
    return "project";
  }

  if (teamRoute?.teamId && isTeamBreadcrumbCrumb(crumb, index, breadcrumbs, organizationSlug)) {
    return "team";
  }

  if (
    domainRoute?.linkedDomainId &&
    isDomainBreadcrumbCrumb(crumb, index, breadcrumbs, organizationSlug)
  ) {
    return "domain";
  }

  return null;
}

function BreadcrumbCrumbContent({
  crumb,
  isLast,
}: {
  crumb: AppShellBreadcrumbItem;
  isLast: boolean;
}) {
  if (crumb.render) {
    return <>{crumb.render()}</>;
  }

  if (crumb.isLoading) {
    return <Skeleton aria-hidden className={cn("rounded-md", isLast ? "h-5 w-28" : "h-4 w-24")} />;
  }

  const tooltip = crumb.title ?? (isLast ? crumb.label : undefined);

  if (isLast || !crumb.href) {
    return (
      <BreadcrumbPage
        className={cn(
          "block truncate font-semibold text-foreground",
          isLast ? "text-base" : "text-sm",
        )}
        title={tooltip}
      >
        {crumb.label}
      </BreadcrumbPage>
    );
  }

  return (
    <BreadcrumbLink
      render={<OrgNavLink href={crumb.href} />}
      className="block truncate font-medium text-muted-foreground hover:text-foreground"
      title={crumb.label}
    >
      {crumb.label}
    </BreadcrumbLink>
  );
}

function SelectorBreadcrumbCrumbContent({
  crumb,
  isLast,
  selectorKind,
  organizationSlug,
  projectRoute,
  teamRoute,
  domainRoute,
  projectName,
  teamName,
  domainName,
}: {
  crumb: AppShellBreadcrumbItem;
  isLast: boolean;
  selectorKind: SelectorCrumbKind;
  organizationSlug: string;
  projectRoute: ReturnType<typeof parseProjectRoute>;
  teamRoute: ReturnType<typeof parseTeamRoute>;
  domainRoute: ReturnType<typeof parseDomainRoute>;
  projectName?: string;
  teamName?: string;
  domainName?: string;
}) {
  if (crumb.render) {
    return <>{crumb.render()}</>;
  }

  if (crumb.isLoading) {
    return <Skeleton aria-hidden className={cn("rounded-md", isLast ? "h-5 w-28" : "h-4 w-24")} />;
  }

  if (selectorKind === "project" && projectRoute) {
    return (
      <ProjectBreadcrumbSelector
        organizationSlug={organizationSlug}
        projectId={projectRoute.projectId}
        projectName={projectName?.trim() || crumb.label || projectRoute.projectId}
        section={projectRoute.section}
        isLast={isLast}
      />
    );
  }

  if (selectorKind === "team" && teamRoute) {
    return (
      <TeamBreadcrumbSelector
        organizationSlug={organizationSlug}
        teamId={teamRoute.teamId}
        teamName={teamName?.trim() || crumb.label || teamRoute.teamId}
        isLast={isLast}
      />
    );
  }

  if (selectorKind === "domain" && domainRoute) {
    return (
      <DomainBreadcrumbSelector
        organizationSlug={organizationSlug}
        linkedDomainId={domainRoute.linkedDomainId}
        domainName={domainName?.trim() || crumb.label || domainRoute.linkedDomainId}
        surface={domainRoute.surface}
        isLast={isLast}
      />
    );
  }

  return <BreadcrumbCrumbContent crumb={crumb} isLast={isLast} />;
}

export const AppShellBreadcrumb = observer(function AppShellBreadcrumb({
  organizationSlug,
}: AppShellBreadcrumbProps) {
  const intl = useIntl();
  const store = useAppShellStore();
  const { client: goSvcClient } = useGoSvcClient();
  const pathname = usePathname();
  const projectRoute = parseProjectRoute(pathname);
  const teamRoute = parseTeamRoute(pathname);
  const domainRoute = parseDomainRoute(pathname);
  const glossaryRoute = parseGlossaryRoute(pathname);
  const translationMemoryRoute = parseTranslationMemoryRoute(pathname);
  const guidelineRoute = parseGuidelineRoute(pathname);
  const resolvedOrganizationSlug =
    projectRoute?.organizationSlug ??
    teamRoute?.organizationSlug ??
    domainRoute?.organizationSlug ??
    glossaryRoute?.organizationSlug ??
    translationMemoryRoute?.organizationSlug ??
    guidelineRoute?.organizationSlug ??
    organizationSlug;

  const projectQuery = useProjectPageQuery(
    resolvedOrganizationSlug,
    projectRoute?.projectId ?? "",
    { enabled: Boolean(projectRoute?.projectId) },
  );

  const teamQuery = useQuery({
    queryKey: ["workspace-team", resolvedOrganizationSlug, teamRoute?.teamId],
    enabled: Boolean(teamRoute?.teamId),
    queryFn: async () => {
      const response = await goSvcClient.team.get(resolvedOrganizationSlug, teamRoute!.teamId);
      return response.team;
    },
  });

  const domainQuery = useQuery({
    queryKey: ["linked-domain", resolvedOrganizationSlug, domainRoute?.linkedDomainId],
    enabled:
      Boolean(domainRoute?.linkedDomainId) &&
      isLiveDomainResearchId(domainRoute?.linkedDomainId ?? ""),
    queryFn: async () => {
      const body = await goSvcClient.domains.getLinkedDomain(
        resolvedOrganizationSlug,
        domainRoute!.linkedDomainId,
      );
      return body.linkedDomain;
    },
  });

  const glossaryQuery = useQuery({
    queryKey: ["glossary", resolvedOrganizationSlug, glossaryRoute?.glossaryId],
    enabled: Boolean(glossaryRoute?.glossaryId),
    queryFn: async () => {
      const glossaryId = glossaryRoute!.glossaryId;
      if (parseLiveProviderGlossaryId(glossaryId)) {
        const response = await apiClient.api.orgs[":organizationSlug"].glossaries[
          ":glossaryId"
        ].$get({
          param: { organizationSlug: resolvedOrganizationSlug, glossaryId },
        });
        if (!response.ok) {
          throw new Error(`Failed to load glossary (${response.status})`);
        }
        return (await response.json()) as GlossaryResponse;
      }

      return (await goSvcClient.glossary.get(
        resolvedOrganizationSlug,
        glossaryId,
      )) as GlossaryResponse;
    },
  });

  const guidelineDocumentQuery = useQuery({
    queryKey: [
      "guideline-document",
      guidelineRoute?.organizationSlug,
      guidelineRoute?.projectId,
      guidelineRoute?.documentId,
    ],
    enabled: Boolean(guidelineRoute?.documentId),
    queryFn: ({ signal }) =>
      goSvcClient.guidelines.getDocument(
        guidelineRoute!.organizationSlug,
        guidelineRoute!.documentId!,
        undefined,
        { signal },
      ),
  });

  const translationMemoryQuery = useQuery({
    queryKey: ["translation-memory", resolvedOrganizationSlug, translationMemoryRoute?.memoryId],
    enabled: Boolean(translationMemoryRoute?.memoryId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["translation-memories"][
        ":memoryId"
      ].$get({
        param: {
          organizationSlug: resolvedOrganizationSlug,
          memoryId: translationMemoryRoute!.memoryId,
        },
      });
      if (!response.ok) {
        throw new Error(`Failed to load translation memory (${response.status})`);
      }
      const body = (await response.json()) as { memory: { name: string } };
      return body.memory;
    },
  });

  const breadcrumbs = store.breadcrumb.applyOverrides(
    getAppShellBreadcrumbs(pathname, intl, {
      projectName: projectQuery.data?.name,
      projectNameLoading: projectQuery.isPending,
      teamName: teamQuery.data?.name,
      teamNameLoading: teamQuery.isPending,
      domainName: domainQuery.data?.domainKey,
      domainNameLoading: domainQuery.isLoading,
      glossaryName: glossaryQuery.data?.glossary?.name,
      glossaryNameLoading: glossaryQuery.isPending,
      translationMemoryName: translationMemoryQuery.data?.name,
      translationMemoryNameLoading: translationMemoryQuery.isPending,
      guidelineDocumentTitle: guidelineDocumentQuery.data?.title,
      guidelineDocumentTitleLoading:
        Boolean(guidelineRoute?.documentId) && guidelineDocumentQuery.isPending,
    }),
  );

  if (breadcrumbs.length === 1) {
    const crumb = breadcrumbs[0]!;

    if (crumb.render) {
      return <>{crumb.render()}</>;
    }

    if (crumb.isLoading) {
      return <Skeleton aria-hidden className="h-5 w-28 rounded-md" />;
    }

    return (
      <BreadcrumbPage className="truncate text-base font-semibold text-foreground">
        {crumb.label}
      </BreadcrumbPage>
    );
  }

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap gap-1.5 text-sm sm:gap-2">
        {breadcrumbs.map((crumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          const selectorKind = resolveSelectorCrumbKind(
            crumb,
            index,
            breadcrumbs,
            resolvedOrganizationSlug,
            projectRoute,
            teamRoute,
            domainRoute,
          );

          return (
            <Fragment key={`${crumb.href ?? crumb.label}-${index}`}>
              {index > 0 ? <BreadcrumbSeparator /> : null}
              <BreadcrumbItem
                className={cn(
                  "min-w-0",
                  isLast
                    ? "max-w-[min(100%,14rem)] sm:max-w-xs md:max-w-sm"
                    : "max-w-[7rem] shrink-0 sm:max-w-[9rem]",
                )}
              >
                {selectorKind ? (
                  <SelectorBreadcrumbCrumbContent
                    crumb={crumb}
                    isLast={isLast}
                    selectorKind={selectorKind}
                    organizationSlug={resolvedOrganizationSlug}
                    projectRoute={projectRoute}
                    teamRoute={teamRoute}
                    domainRoute={domainRoute}
                    projectName={projectQuery.data?.name}
                    teamName={teamQuery.data?.name}
                    domainName={domainQuery.data?.domainKey}
                  />
                ) : (
                  <BreadcrumbCrumbContent crumb={crumb} isLast={isLast} />
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
});
