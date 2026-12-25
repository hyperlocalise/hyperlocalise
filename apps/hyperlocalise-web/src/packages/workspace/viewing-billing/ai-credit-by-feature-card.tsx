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
import type { ComponentProps, ReactElement } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import { billingSettingsContentMessages as messages } from "./billing.messages";
import { BillingCard, BillingCardHeader, formatBillingUsd } from "./showing-cards/billing-card";

/** What one area of the product used, in US dollars. */
export type AiCreditRow = { key: string; label: string; charge: number };

/** Splits this cycle's AI credit by product area. */
export function AiCreditByFeatureCard({
  rows,
  total,
  isLoading,
  isUnavailable,
  renderReportLink,
}: {
  /** Largest first. */
  rows: readonly AiCreditRow[];
  /** All of this cycle, also what has no row. */
  total: number;
  isLoading: boolean;
  isUnavailable: boolean;
  renderReportLink: (props: ComponentProps<"a">) => ReactElement;
}) {
  const intl = useIntl();
  return (
    <BillingCard className="min-w-0 flex-1 gap-2.5">
      <BillingCardHeader
        title={<FormattedMessage {...messages.aiCreditByFeature} />}
        action={renderReportLink({
          className:
            "inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline",
          children: (
            <>
              <FormattedMessage {...messages.viewAiUsage} />
              <ArrowRightIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
            </>
          ),
        })}
      />
      <Text size="small" lineHeight="none" tone="subtle">
        <FormattedMessage {...messages.aiCreditByFeatureDescription} />
      </Text>

      {isLoading ? (
        <Box display="flex" flexDirection="column" spacing="1.5u" border="top" paddingTop="1.5u">
          <Skeleton height={4} width="full" />
          <Skeleton height={4} width="4/5" />
          <Skeleton height={4} width="3/5" />
        </Box>
      ) : isUnavailable ? (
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
