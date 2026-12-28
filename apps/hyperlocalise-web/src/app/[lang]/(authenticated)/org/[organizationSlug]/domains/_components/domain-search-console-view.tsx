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
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GSC_DEFAULT_DATE_RANGE, type GscDateRange } from "@/lib/gsc/constants";
import { SearchConsole } from "@/packages/domains/following-search/search-console";
import { searchConsoleMessages as messages } from "@/packages/domains/following-search/search-console.messages";

import { useDomainResearch } from "./domain-research-context";
import { DomainSearchConsoleConnect } from "./domain-search-console-connect";
import { useDomainSearchConsole } from "./use-domain-search-console";

export function DomainSearchConsoleView({
  linkedDomainId,
  organizationSlug,
  canManageConnection,
}: {
  linkedDomainId: string;
  organizationSlug: string;
  canManageConnection: boolean;
}) {
  const { client } = useGoSvcClient();
  const [dateRange, setDateRange] = useState<GscDateRange>(GSC_DEFAULT_DATE_RANGE);
  const research = useDomainResearch();
  const domain = research?.domain ?? null;
  const searchConsole = useDomainSearchConsole({
    organizationSlug,
    linkedDomainId,
    domainKey: domain?.domainKey ?? null,
    localeId: research?.localeId ?? null,
    dateRange,
  });

  if (!domain) {
    return null;
  }

  const performance = searchConsole.data;
  if (searchConsole.isPending) {
    return (
      <Rows spacing="3u">
        <Skeleton shape="control" height={9} width={72} maxWidth="full" />
        <LoadingRows
          label={<FormattedMessage {...messages.loading} />}
          rows={8}
          value
          frame="outline"
        />
      </Rows>
    );
  }
  if (searchConsole.isError || !performance) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.loadError} />
      </TypographyP>
    );
  }

  const isConnected = searchConsole.live && performance.status !== "sample";
  return (
    <SearchConsole
      domainKey={domain.domainKey}
      performance={performance}
      dateRange={dateRange}
      onDateRangeChange={setDateRange}
      connectAction={
        <DomainSearchConsoleConnect
          organizationSlug={organizationSlug}
          linkedDomainId={linkedDomainId}
          canManageConnection={canManageConnection}
        />
      }
      manageLink={
        isConnected ? <OrgNavLink href={`/org/${organizationSlug}/integrations`} /> : undefined
      }
      onInspect={
        isConnected
          ? async (url) => {
              const { inspection } = await withGoSvcErrorReason(
                client.domains.inspectSearchConsole(organizationSlug, linkedDomainId, { url }),
              );
              return inspection;
            }
          : undefined
      }
    />
  );
}
