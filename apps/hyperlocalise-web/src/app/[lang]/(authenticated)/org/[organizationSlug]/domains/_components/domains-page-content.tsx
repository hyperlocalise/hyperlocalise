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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { buildDomainPath } from "@/components/app-shell/navigation-config";
import { PageShell } from "@/components/ui/page-shell";
import { linkedDomainToResearchDomain } from "@/lib/domains/research-prototype";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { DomainList } from "@/packages/domains/tracking-domains/domain-list";

import { linkedDomainsQueryKey, useLinkedDomains } from "./use-linked-domains";
import { WorkspaceAddDomainDialog } from "./workspace-add-domain-dialog";

export function DomainsPageContent({
  organizationSlug,
  allowLinkDomains,
  initialDomainSlug,
}: {
  organizationSlug: string;
  allowLinkDomains: boolean;
  initialDomainSlug?: string;
}) {
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const linkedDomainsQuery = useLinkedDomains(organizationSlug);
  const linkedDomains = linkedDomainsQuery.data;
  const domains = (linkedDomains ?? []).map((domain) => linkedDomainToResearchDomain(domain));
  const [dialogOpen, setDialogOpen] = useState(false);
  /** The domain whose locales are edited; null adds a new domain. Kept while the dialog closes. */
  const [editing, setEditing] = useState<LinkedDomainPublic | null>(null);
  const openedClaimRef = useRef(false);

  useEffect(() => {
    if (!allowLinkDomains || !initialDomainSlug || openedClaimRef.current) return;
    openedClaimRef.current = true;
    setDialogOpen(true);
    router.replace(`/org/${organizationSlug}/domains`, { scroll: false });
  }, [allowLinkDomains, initialDomainSlug, organizationSlug, router]);
  const projectsQuery = useQuery({
    queryKey: ["translation-projects", organizationSlug, "domain-link"],
    enabled: allowLinkDomains && dialogOpen,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects.map((project) => ({
          id: project.id,
          name: project.name,
          icon: project.icon,
        }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't load projects"), { cause: error });
      }
    },
  });

  function openDialog(domain: LinkedDomainPublic | null) {
    setEditing(domain);
    setDialogOpen(true);
  }

  function reloadDomains() {
    void queryClient.invalidateQueries({ queryKey: linkedDomainsQueryKey(organizationSlug) });
  }

  return (
    <PageShell data-testid="page-domains">
      <DomainList
        domains={linkedDomains ? domains : null}
        isLoading={linkedDomainsQuery.isPending}
        onAddDomain={allowLinkDomains ? () => openDialog(null) : undefined}
        onEditLocales={
          allowLinkDomains
            ? (domainId) => {
                const linkedDomain = linkedDomains?.find((item) => item.id === domainId);
                if (linkedDomain) openDialog(linkedDomain);
              }
            : undefined
        }
        renderLink={({ domainId, ...link }) => (
          <OrgNavLink href={buildDomainPath(organizationSlug, domainId, "overview")} {...link} />
        )}
      />

      {allowLinkDomains ? (
        <WorkspaceAddDomainDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          organizationSlug={organizationSlug}
          mode={editing ? "edit" : "create"}
          initialStep={editing ? "markets" : "details"}
          initialLinkedDomain={editing ?? undefined}
          initialSelectedMarketIds={editing?.marketIds ?? []}
          initialDomainSlug={editing ? undefined : initialDomainSlug}
          existingDomains={domains}
          projects={projectsQuery.data ?? []}
          projectsLoading={projectsQuery.isPending}
          projectsFailed={projectsQuery.isLoadingError}
          onComplete={() => {
            reloadDomains();
            if (!editing) {
              router.push(`/org/${organizationSlug}/domains`);
            }
          }}
          onVerified={(domain) => {
            reloadDomains();
            router.push(buildDomainPath(organizationSlug, domain.id, "overview"));
          }}
        />
      ) : null}
    </PageShell>
  );
}
