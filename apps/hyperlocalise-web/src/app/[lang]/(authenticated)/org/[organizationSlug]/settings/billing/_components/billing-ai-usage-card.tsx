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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { aiModelName } from "@/components/reports/ai-model-name";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { aiGroupLabel } from "@/packages/reports/showing-figures/ai-usage-labels";
import { AiCreditByFeatureCard } from "@/packages/workspace/viewing-billing/ai-credit-by-feature-card";

/** At most this many product areas are listed; the rest stay in the AI usage report. */
const MAX_AREAS = 4;

/** A day as the reports API takes it, in the viewer's time zone. */
export function toReportDay(timestamp: number) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Loads this cycle's AI credit by product area, from the AI usage report. */
export function BillingAiUsageCard({
  organizationSlug,
  cycleStart,
}: {
  organizationSlug: string;
  cycleStart: number | null;
}) {
  const intl = useIntl();
  const { client, loading: goSvcLoading } = useGoSvcClient();
  const from = cycleStart ? toReportDay(cycleStart) : null;
  const to = toReportDay(Date.now());
  const usageQuery = useQuery({
    queryKey: ["billing-ai-usage", organizationSlug, from, to],
    enabled: !goSvcLoading && from !== null,
    retry: false,
    queryFn: ({ signal }) =>
      client.reports.aiUsage(
        organizationSlug,
        { from: from ?? to, to, groupBy: "area", rankBy: "charge" },
        { signal },
      ),
  });

  const total = Number(usageQuery.data?.totals.chargeUsd ?? 0);
  const rows = (usageQuery.data?.rows ?? [])
    .map((row) => ({
      key: row.key ?? "none",
      label: aiGroupLabel(intl, "area", row, aiModelName),
      charge: Number(row.chargeUsd),
    }))
    .filter((row) => row.charge > 0)
    .sort((left, right) => right.charge - left.charge)
    .slice(0, MAX_AREAS);

  return (
    <AiCreditByFeatureCard
      rows={rows}
      total={total}
      isLoading={usageQuery.isLoading}
      isUnavailable={usageQuery.isError || from === null}
      renderReportLink={(props) => (
        <OrgNavLink {...props} ref={undefined} href={`/org/${organizationSlug}/reports?tab=ai`} />
      )}
    />
  );
}
