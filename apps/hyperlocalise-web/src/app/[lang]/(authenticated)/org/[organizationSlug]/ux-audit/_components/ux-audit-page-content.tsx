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
import { useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { storedFileAppUrl } from "@/lib/file-storage/stored-file-app-url";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { uxAuditLocaleOf, uxAuditMarkets } from "@/lib/ux-audit/markets";
import { toUxAudit } from "@/lib/ux-audit/to-ux-audit";
import type { UxAuditWire } from "@/lib/ux-audit/types";
import { UxAuditView } from "@/packages/ux-audits/checking-markets/ux-audit-view";

import { CreateIssueDialog } from "./create-issue-dialog";
import { uxAuditPageMessages } from "./ux-audit-page.messages";

/** go-svc's uxAuditMaxMarkets: it refuses more. */
const MAX_MARKETS = 16;
/** What the start says about the size of an audit. */
const MAX_PAGES = 100;
const REFRESH_MS = 4_000;

/** The workspace's UX audit: the start, the markets while they are checked, or the report. */
export function UxAuditPageContent({
  organizationSlug,
  canRunAudits,
  canCreateIssues,
}: {
  organizationSlug: string;
  canRunAudits: boolean;
  canCreateIssues: boolean;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [issueProblemId, setIssueProblemId] = useState<string | null>(null);
  const queryKey = ["ux-audit", organizationSlug];
  const latest = useQuery({
    queryKey,
    queryFn: async () => (await client.uxAudits.latest(organizationSlug)).uxAudit,
    enabled: !loading,
    refetchInterval: ({ state }) =>
      state.data?.status === "queued" || state.data?.status === "checking" ? REFRESH_MS : false,
  });
  const markets = useMemo(() => uxAuditMarkets(intl.locale), [intl.locale]);
  const audit = useMemo(
    () =>
      latest.data
        ? toUxAudit(latest.data, {
            readerLocale: intl.locale,
            fileUrl: (fileId) => storedFileAppUrl(organizationSlug, fileId),
          })
        : null,
    [latest.data, intl.locale, organizationSlug],
  );

  /** Shows what go-svc answered at once, in place of an older answer that is still on its way. */
  const show = async (request: Promise<{ uxAudit: UxAuditWire }>) => {
    const { uxAudit } = await withGoSvcErrorReason(request);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, uxAudit);
  };

  if (latest.data === undefined) {
    return (
      <PageShell>
        {latest.isError ? (
          <LoadError
            title={intl.formatMessage(uxAuditPageMessages.loadFailed)}
            titleTagName="h1"
            onRetry={() => void latest.refetch()}
            retrying={latest.isRefetching}
          />
        ) : (
          <Skeleton height={240} width="full" />
        )}
      </PageShell>
    );
  }

  return (
    <PageShell>
      <UxAuditView
        audit={audit}
        markets={markets}
        maxMarkets={MAX_MARKETS}
        maxPages={MAX_PAGES}
        initialSite={audit?.site}
        initialMarketIds={audit?.markets.map(({ market }) => market.id)}
        onSuggestMarkets={async (siteUrl) =>
          (await client.uxAudits.suggestMarkets(organizationSlug, siteUrl)).countries
        }
        offersSchedule
        onCheckVerified={async (siteUrl) =>
          (await client.uxAudits.site(organizationSlug, siteUrl)).verified
        }
        onStart={
          canRunAudits
            ? ({ siteUrl, marketIds, includesCheckout, repeatsWeekly }) =>
                show(
                  client.uxAudits.start(organizationSlug, {
                    siteUrl,
                    markets: marketIds.map((country) => ({
                      country,
                      locale: uxAuditLocaleOf(country),
                    })),
                    includesCheckout,
                    repeatsWeekly,
                  }),
                )
            : undefined
        }
        onCancel={
          canRunAudits
            ? (auditId) => show(client.uxAudits.cancel(organizationSlug, auditId))
            : undefined
        }
        onRepeatChange={
          canRunAudits
            ? (repeats) => show(client.uxAudits.setRepeating(organizationSlug, repeats))
            : undefined
        }
        onDismiss={
          canRunAudits
            ? (problemId) => show(client.uxAudits.dismissProblem(organizationSlug, problemId))
            : undefined
        }
        onRestore={
          canRunAudits
            ? (problemId) => show(client.uxAudits.restoreProblem(organizationSlug, problemId))
            : undefined
        }
        onCreateIssue={canCreateIssues ? setIssueProblemId : undefined}
      />
      <CreateIssueDialog
        organizationSlug={organizationSlug}
        problemId={issueProblemId}
        onClose={() => setIssueProblemId(null)}
        onCreated={() => queryClient.invalidateQueries({ queryKey })}
      />
    </PageShell>
  );
}
