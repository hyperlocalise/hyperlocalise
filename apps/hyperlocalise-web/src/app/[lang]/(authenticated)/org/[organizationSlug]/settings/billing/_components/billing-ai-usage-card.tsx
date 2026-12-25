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
import { ArrowRightIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { aiModelName } from "@/components/reports/ai-model-name";
import { aiGroupLabel } from "@/packages/reports/showing-figures/ai-usage-labels";
import { Text } from "@/components/ui/typography";
import { Column } from "@/components/ui/layout/column";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Meter } from "@/components/ui/meter";

import { billingSettingsContentMessages as messages } from "./billing-settings-content.messages";
import { BillingCard, BillingCardHeader, formatBillingUsd } from "./billing-card";

/** At most this many product areas are listed; the rest stay in the AI usage report. */
const MAX_AREAS = 4;

/** A day as the reports API takes it, in the viewer's time zone. */
export function toReportDay(timestamp: number) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Splits this cycle's AI credit by product area, from the AI usage report. */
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
  const reportHref = `/org/${organizationSlug}/reports?tab=ai`;

  return (
    <BillingCard className="min-w-0 flex-1 gap-2.5">
      <BillingCardHeader
        title={<FormattedMessage {...messages.aiCreditByFeature} />}
        action={
          <Link
            href={reportHref}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            <FormattedMessage {...messages.viewAiUsage} />
            <ArrowRightIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
          </Link>
        }
      />
      <Text size="small" lineHeight="none" tone="subtle">
        <FormattedMessage {...messages.aiCreditByFeatureDescription} />
      </Text>

      {usageQuery.isLoading ? (
        <Box display="flex" flexDirection="column" spacing="1.5u" border="top" paddingTop="1.5u">
          <Skeleton height={4} width="full" />
          <Skeleton height={4} width="4/5" />
          <Skeleton height={4} width="3/5" />
        </Box>
      ) : usageQuery.isError || from === null ? (
        <Box tagName="p" border="top" paddingTop="1.5u" textSize="small" textTone="subtle">
          <FormattedMessage {...messages.aiCreditByFeatureUnavailable} />
        </Box>
      ) : rows.length === 0 ? (
        <Box tagName="p" border="top" paddingTop="1.5u" textSize="small" textTone="subtle">
          <FormattedMessage {...messages.aiCreditByFeatureEmpty} />
        </Box>
      ) : (
        <Box border="top">
          <List variant="divided" density="compact" size="small">
            {rows.map((row) => {
              const share = total > 0 ? Math.min(100, (row.charge / total) * 100) : 0;
              return (
                <ListItem key={row.key}>
                  <Row spacing="1.5u" alignY="center">
                    <Column tagName="span" width="9.25rem" alignY="center">
                      <Text
                        tagName="span"
                        display="block"
                        size="inherit"
                        weight="medium"
                        tone="content"
                        lineClamp={1}
                      >
                        {row.label}
                      </Text>
                    </Column>
                    <Column tagName="span" alignY="center">
                      <Meter size="small" value={share} />
                    </Column>
                    <Column
                      tagName="span"
                      width="4.125rem"
                      alignY="center"
                      textAlign="end"
                      textWeight="semibold"
                      textTone="content"
                      textNumeric="tabular"
                    >
                      {formatBillingUsd(intl, row.charge)}
                    </Column>
                  </Row>
                </ListItem>
              );
            })}
          </List>
        </Box>
      )}
    </BillingCard>
  );
}
