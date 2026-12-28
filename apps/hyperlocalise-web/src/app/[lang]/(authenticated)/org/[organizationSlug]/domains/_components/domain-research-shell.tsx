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
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/ui/page-shell";
import { TypographyP } from "@/components/ui/typography";
import { getResearchMarket, type DomainResearchNavId } from "@/lib/domains/research-prototype";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";
import type { LinkedDomain } from "@/packages/domains/adding-domains/linked-domain";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";
import { ResearchLocalePicker } from "@/packages/domains/researching-domains/research-locale-picker";
import { DomainPageHeader } from "@/packages/domains/tracking-domains/domain-page-header";
import { DomainStatusBadge } from "@/packages/domains/tracking-domains/domain-status-badge";

import { DomainResearchContext } from "./domain-research-context";
import { DomainResearchMissingDomain } from "./domain-research-missing-domain";
import { linkedDomainsQueryKey } from "./use-linked-domains";

import { domainResearchHref, resolveDomainResearch } from "./resolve-domain-research";
import { liveDomainResearchQueryKey, useLiveDomainResearch } from "./use-live-domain-research";
import { domainResearchSharedMessages as sharedMessages } from "./domain-research-shared.messages";
import { domainResearchShellMessages as messages } from "./domain-research-shell.messages";
import { WorkspaceAddDomainDialog } from "./workspace-add-domain-dialog";

export function DomainResearchShell({
  organizationSlug,
  linkedDomainId,
  surface,
  canEditLocales = false,
  children,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  surface: DomainResearchNavId;
  canEditLocales?: boolean;
  children: ReactNode;
}) {
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const [editLocalesOpen, setEditLocalesOpen] = useState(false);
  const search = useSearchParams().toString();
  const requestedLocaleId = new URLSearchParams(search).get("locale");
  const research = useLiveDomainResearch(organizationSlug, linkedDomainId);
  const fullCatalog = research.data?.catalog ?? null;
  const linkedDomain = research.data?.linkedDomain;
  const { domain, locale, catalog, isVerified } = useMemo(
    () => resolveDomainResearch({ catalog: fullCatalog, linkedDomain, requestedLocaleId }),
    [fullCatalog, linkedDomain, requestedLocaleId],
  );
  const localeId = locale?.id ?? null;
  const context = useMemo(
    () => (domain ? { domain, localeId, catalog } : null),
    [catalog, domain, localeId],
  );

  function hrefFor(nextLocaleId: string | null) {
    return domainResearchHref({
      organizationSlug,
      linkedDomainId,
      surface,
      search,
      localeId: nextLocaleId,
    });
  }

  // A locale the domain doesn't have, or none, becomes the one that is shown.
  const canonicalHref = domain && requestedLocaleId !== localeId ? hrefFor(localeId) : null;
  useEffect(() => {
    if (canonicalHref) {
      router.replace(canonicalHref, { scroll: false });
    }
  }, [canonicalHref, router]);

  if (research.isPending) {
    return (
      <PageShell>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.loading} />
        </TypographyP>
      </PageShell>
    );
  }

  // A failed refresh keeps the loaded research on screen; only a failed first load has none.
  if (research.isError && !research.data) {
    return (
      <PageShell>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.loadError} />
        </TypographyP>
      </PageShell>
    );
  }

  if (!domain || !context) {
    return (
      <PageShell>
        <DomainResearchMissingDomain organizationSlug={organizationSlug} />
      </PageShell>
    );
  }

  function changeLocale(nextLocaleId: string) {
    router.replace(hrefFor(nextLocaleId), { scroll: false });
  }

  function handleLocalesSaved(updated: LinkedDomain) {
    const researchKey = liveDomainResearchQueryKey(organizationSlug, linkedDomainId);
    // The dialog hands back what the server sent, which is the whole linked domain.
    const linkedDomain = updated as LinkedDomainPublic;
    queryClient.setQueryData<typeof research.data>(researchKey, (current) =>
      current ? { ...current, linkedDomain } : current,
    );
    void queryClient.invalidateQueries({ queryKey: researchKey });
    void queryClient.invalidateQueries({ queryKey: linkedDomainsQueryKey(organizationSlug) });

    const savedIds = updated.marketIds.filter((marketId) => getResearchMarket(marketId));
    if (requestedLocaleId && !savedIds.includes(requestedLocaleId)) {
      router.replace(hrefFor(savedIds[0] ?? null), { scroll: false });
    }
  }

  const canOpenEditLocales = canEditLocales && linkedDomain?.status === "verified";
  // Search Console and the deep audit work without research for the locale.
  const needsResearch = surface !== "search-console" && surface !== "audit";
  const showNoLocalesState = isVerified && domain.locales.length === 0 && needsResearch;

  return (
    <PageShell spacing="3u" data-testid="page-domain">
      <DomainPageHeader
        titleVisibility="visible"
        title={domain.domainKey}
        badge={<DomainStatusBadge status={domain.status} />}
      />

      {/* The deep audit covers every locale it finds, so the picker does not apply. */}
      {surface !== "audit" && locale ? (
        <ResearchLocalePicker
          locales={domain.locales}
          localeId={locale.id}
          onLocaleChange={changeLocale}
          onEditLocales={canOpenEditLocales ? () => setEditLocalesOpen(true) : undefined}
        />
      ) : showNoLocalesState ? (
        <DomainResearchEmpty
          title={<FormattedMessage {...messages.noLocalesTitle} />}
          description={<FormattedMessage {...messages.noLocalesDescription} />}
          action={
            canOpenEditLocales ? (
              <Button type="button" size="sm" onClick={() => setEditLocalesOpen(true)}>
                <FormattedMessage {...messages.editLocales} />
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {!isVerified ? (
        <DomainResearchEmpty
          title={<FormattedMessage {...sharedMessages.pendingTitle} />}
          description={<FormattedMessage {...sharedMessages.pendingDescription} />}
        />
      ) : !needsResearch ? (
        <DomainResearchContext value={context}>{children}</DomainResearchContext>
      ) : catalog && locale ? (
        // The key makes every view start fresh in another locale.
        <DomainResearchContext value={context} key={`${linkedDomainId}-${locale.id}`}>
          {children}
        </DomainResearchContext>
      ) : null}

      {canOpenEditLocales && linkedDomain ? (
        <WorkspaceAddDomainDialog
          open={editLocalesOpen}
          onOpenChange={setEditLocalesOpen}
          organizationSlug={organizationSlug}
          mode="edit"
          initialStep="markets"
          initialLinkedDomain={linkedDomain}
          initialSelectedMarketIds={linkedDomain.marketIds}
          onComplete={handleLocalesSaved}
        />
      ) : null}
    </PageShell>
  );
}
