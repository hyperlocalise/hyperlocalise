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

import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { TypographyP } from "@/components/ui/typography";
import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import {
  buildLocalisationAuditCriteria,
  groupLocalisationAuditCriteria,
} from "@/lib/localisation-audit/criteria";
import { LOCALISATION_AUDIT_METHODOLOGY_VERSION } from "@/lib/localisation-audit/credits/catalog";
import { LOCALISATION_DEEP_AUDIT_DEFAULT_PAGE_LIMIT } from "@/lib/localisation-audit/deep/types";
import { AuditFindings } from "@/packages/domains/auditing-domains/audit-findings";
import { DomainAudit } from "@/packages/domains/auditing-domains/domain-audit";
import {
  ALL_AUDIT_FINDINGS,
  type DomainAuditRun,
} from "@/packages/domains/auditing-domains/domain-audit-run";
import { domainAuditMessages as messages } from "@/packages/domains/auditing-domains/domain-audit.messages";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import {
  useDeepAuditActions,
  useDomainDeepAuditDetail,
  useDomainDeepAudits,
} from "./use-domain-deep-audits";

export function DomainAuditView({
  organizationSlug,
  linkedDomainId,
  canRun,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  canRun: boolean;
}) {
  const live = isLiveDomainResearchId(linkedDomainId);
  const runs = useDomainDeepAudits({ organizationSlug, linkedDomainId, enabled: live });
  const { start, cancel } = useDeepAuditActions({ organizationSlug, linkedDomainId });

  if (!live) {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.prototypeTitle} />}
        description={<FormattedMessage {...messages.prototypeDescription} />}
      />
    );
  }
  if (runs.isPending) {
    return <LoadingRows rows={4} density="two-lines" value frame="outline" />;
  }
  if (runs.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={() => void runs.refetch()}
      />
    );
  }
  return (
    <DomainAudit
      runs={runs.data}
      defaultPageLimit={LOCALISATION_DEEP_AUDIT_DEFAULT_PAGE_LIMIT}
      onRun={canRun ? () => start.mutateAsync() : undefined}
      onCancel={canRun ? (runId) => cancel.mutateAsync(runId) : undefined}
      renderFindings={(run) => (
        <DomainAuditFindings
          organizationSlug={organizationSlug}
          linkedDomainId={linkedDomainId}
          run={run}
        />
      )}
    />
  );
}

/** Loads a run's findings, filtered by go-svc. */
function DomainAuditFindings({
  organizationSlug,
  linkedDomainId,
  run,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  run: DomainAuditRun;
}) {
  const [filter, setFilter] = useState(ALL_AUDIT_FINDINGS);
  const { checkId, ...query } = filter;
  const detail = useDomainDeepAuditDetail({
    organizationSlug,
    linkedDomainId,
    runId: run.id,
    query: { creditId: checkId, ...query },
  });

  if (detail.isPending) {
    return <LoadingRows rows={5} density="two-lines" icon value frame="outline" />;
  }
  const pages = detail.data?.pages ?? [];
  const latest = pages.at(-1);
  const summary = latest?.deepAudit.summary;
  if (!latest || !summary) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.loadError} />
      </TypographyP>
    );
  }
  return (
    <AuditFindings
      detail={{
        checks: groupLocalisationAuditCriteria(
          buildLocalisationAuditCriteria(summary.credits, [], {
            methodologyVersion: LOCALISATION_AUDIT_METHODOLOGY_VERSION,
          }),
        ),
        checkReach: summary.creditStats,
        templateKeys: summary.templates.map((template) => template.key),
        locales: summary.detectedLocales.map((entry) => entry.locale),
        findings: pages.flatMap((page) => page.findings),
        findingsTotal: latest.findingsTotal,
      }}
      comparesRuns={run.previousRunId !== null}
      filter={filter}
      onFilterChange={setFilter}
      isRefreshing={detail.isPlaceholderData}
      onShowMore={() => void detail.fetchNextPage()}
      isLoadingMore={detail.isFetchingNextPage}
    />
  );
}
