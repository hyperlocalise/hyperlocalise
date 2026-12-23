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
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PlusIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { buildDomainPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, TypographyP } from "@/components/ui/typography";
import { linkedDomainToResearchDomain } from "@/lib/domains/research-prototype";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { cn } from "@/lib/primitives/cn";

import { PageShell } from "@/components/ui/page-shell";
import { AddDomainDialog } from "./add-domain-dialog";
import { DomainResearchEmpty } from "./domain-research-empty";
import { DomainStatusBadge } from "./domain-status-badge";
import { domainsPageContentMessages as messages } from "./domains-page-content.messages";
import { linkedDomainsQueryKey, useLinkedDomains } from "./use-linked-domains";

import styles from "./domain-header.module.css";

const LIST_GRID_CLASS =
  "grid grid-cols-1 items-center gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_4rem_auto_auto]";

export function DomainsPageContent({
  organizationSlug,
  allowLinkDomains,
  initialDomainSlug,
}: {
  organizationSlug: string;
  allowLinkDomains: boolean;
  initialDomainSlug?: string;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const linkedDomainsQuery = useLinkedDomains(organizationSlug);
  const linkedDomains = linkedDomainsQuery.data;
  const domains = (linkedDomains ?? []).map((domain) => linkedDomainToResearchDomain(domain));
  const hasDomains = domains.length > 0;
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
        return body.projects.map((project) => ({ id: project.id, name: project.name }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Failed to load projects"), { cause: error });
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

  const addDomainAction = allowLinkDomains ? (
    <Button type="button" size="sm" onClick={() => openDialog(null)}>
      <PlusIcon />
      <FormattedMessage {...messages.addDomain} />
    </Button>
  ) : undefined;

  return (
    <PageShell>
      <div className={styles.header}>
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.pageTitle} />}
          actions={hasDomains ? addDomainAction : null}
        />
      </div>

      <Box overflow="hidden" borderRadius="medium" border="standard" background="surface">
        {hasDomains ? (
          <div
            className={cn(
              LIST_GRID_CLASS,
              "hidden border-b border-border bg-muted-faint text-xs font-medium text-muted-foreground md:grid",
            )}
          >
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnDomain} />
            </Text>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnLocales} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnScore} />
            </Text>
            <Text tagName="span" size="inherit" />
            <Text tagName="span" size="inherit" />
          </div>
        ) : null}
        {linkedDomainsQuery.isPending ? (
          <TypographyP className="px-4 py-6" size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
        ) : !linkedDomains ? (
          <TypographyP className="px-4 py-6" size="small" tone="subtle">
            <FormattedMessage {...messages.loadError} />
          </TypographyP>
        ) : !hasDomains ? (
          <Box padding="2u">
            <DomainResearchEmpty
              firstUse
              title={<FormattedMessage {...messages.emptyTitle} />}
              description={<FormattedMessage {...messages.emptyDescription} />}
              action={addDomainAction}
            />
          </Box>
        ) : (
          <Rows tagName="ul" role="list" spacing="0" dividers>
            {domains.map((domain) => (
              <Box tagName="li" key={domain.id}>
                <div
                  className={cn(
                    LIST_GRID_CLASS,
                    "hover:bg-accent-muted focus-within:bg-accent-muted",
                  )}
                >
                  <Box minWidth="0">
                    <OrgNavLink
                      href={buildDomainPath(organizationSlug, domain.id, "overview")}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      {domain.domainKey}
                    </OrgNavLink>
                  </Box>
                  <Row spacing="0.75u" wrap="wrap" constrainChildren={false} width="auto">
                    {domain.locales.map((locale) => (
                      <Badge key={locale.id} variant="secondary">
                        {locale.label}
                      </Badge>
                    ))}
                  </Row>
                  <Box
                    tagName="span"
                    textAlign="end"
                    textNumeric="tabular"
                    textSize="small"
                    textTone="subtle"
                    hideBelow="medium"
                    display="block"
                  >
                    {domain.score ?? intl.formatMessage(messages.scoreUnavailable)}
                  </Box>
                  <DomainStatusBadge status={domain.status} />
                  <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
                    {allowLinkDomains && domain.status === "verified" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        onClick={() => {
                          const linkedDomain = linkedDomains?.find((item) => item.id === domain.id);
                          if (linkedDomain) openDialog(linkedDomain);
                        }}
                      >
                        <FormattedMessage {...messages.editLocales} />
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      render={
                        <OrgNavLink
                          href={buildDomainPath(organizationSlug, domain.id, "overview")}
                        />
                      }
                    >
                      <FormattedMessage {...messages.openDomain} />
                    </Button>
                  </Row>
                </div>
              </Box>
            ))}
          </Rows>
        )}
      </Box>

      {allowLinkDomains ? (
        <AddDomainDialog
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
