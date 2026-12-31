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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStateRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { NothingFound } from "@/components/ui/nothing-found";

import { PAGE_NAMES } from "../showing-markets/page-names";
import {
  effortOf,
  priorityOf,
  rankFindings,
  type UxAudit,
  type UxAuditDevice,
  type UxAuditLevel,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import { PriorityIcon, PriorityName } from "./priority";

const ALL = "all";
const COLUMN_COUNT = 4;

export const LEVELS: Record<UxAuditLevel, MessageDescriptor> = {
  low: messages.levelLow,
  medium: messages.levelMedium,
  high: messages.levelHigh,
};

/** Every problem of an audit, which people can narrow to a market or a device. */
export function ReportProblems({
  audit,
  onOpenFinding,
}: {
  audit: UxAudit;
  onOpenFinding: (findingId: string) => void;
}) {
  const intl = useIntl();
  const [marketId, setMarketId] = useState(ALL);
  const [device, setDevice] = useState<UxAuditDevice | typeof ALL>(ALL);
  const ranked = rankFindings(audit.markets);
  const shown = ranked.filter(
    ({ finding, market }) =>
      (marketId === ALL || market.id === marketId) &&
      (device === ALL || finding.devices.includes(device)),
  );
  const marketOptions = [
    { value: ALL, label: intl.formatMessage(messages.allMarkets) },
    ...audit.markets.map(({ market }) => ({ value: market.id, label: market.name })),
  ];
  const deviceOptions: { value: UxAuditDevice | typeof ALL; label: string }[] = [
    { value: ALL, label: intl.formatMessage(messages.phoneAndDesktop) },
    { value: "phone", label: intl.formatMessage(messages.phone) },
    { value: "desktop", label: intl.formatMessage(messages.desktop) },
  ];

  return (
    <Rows spacing="2u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <Row spacing="1u" width="auto" wrap="wrap" constrainChildren={false}>
          <Select
            items={marketOptions}
            value={marketId}
            onValueChange={(next) => setMarketId(next ?? ALL)}
          >
            <SelectTrigger
              size="compact"
              active={marketId !== ALL}
              aria-label={intl.formatMessage(messages.marketFilter)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {marketOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {audit.devices.length > 1 ? (
            <Select
              items={deviceOptions}
              value={device}
              onValueChange={(next) => setDevice(next ?? ALL)}
            >
              <SelectTrigger
                size="compact"
                active={device !== ALL}
                aria-label={intl.formatMessage(messages.deviceFilter)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {deviceOptions.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </Row>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.problemOrder} />
        </Text>
      </Row>
      <Table rowHover stackBelow="small" aria-label={intl.formatMessage(messages.tabProblems)}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.columnProblem} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.columnMarket} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.columnPriority} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.columnEffort} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.length === 0 ? (
            ranked.length > 0 ? (
              <TableStateRow colSpan={COLUMN_COUNT}>
                <NothingFound
                  things="problems"
                  size="compact"
                  isFiltered
                  onClearFilters={() => {
                    setMarketId(ALL);
                    setDevice(ALL);
                  }}
                />
              </TableStateRow>
            ) : (
              <TableStateRow
                colSpan={COLUMN_COUNT}
                title={<FormattedMessage {...messages.nothingFound} />}
              />
            )
          ) : (
            shown.map(({ finding, market }) => {
              const priority = priorityOf(finding);
              return (
                <TableRow key={finding.id} onClick={() => onOpenFinding(finding.id)}>
                  <TableCell>
                    <Row spacing="1.5u" alignY="center">
                      <PriorityIcon priority={priority} />
                      <Box minWidth="0">
                        <button
                          type="button"
                          className="touch-area rounded-sm text-start text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpenFinding(finding.id);
                          }}
                        >
                          {finding.title}
                        </button>
                        <Text size="xsmall" tone="subtle">
                          <FormattedMessage {...PAGE_NAMES[finding.page]} />
                        </Text>
                      </Box>
                    </Row>
                  </TableCell>
                  <TableCell label={<FormattedMessage {...messages.columnMarket} />}>
                    {market.name}
                  </TableCell>
                  <TableCell label={<FormattedMessage {...messages.columnPriority} />}>
                    <PriorityName priority={priority} />
                  </TableCell>
                  <TableCell label={<FormattedMessage {...messages.columnEffort} />}>
                    <FormattedMessage {...LEVELS[effortOf(finding)]} />
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </Rows>
  );
}
