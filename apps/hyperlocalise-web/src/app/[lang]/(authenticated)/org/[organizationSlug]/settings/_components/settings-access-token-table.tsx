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
import { FormattedMessage, useIntl } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";

import type { AccessTokenSummary } from "./access-token-lifecycle";
import { formatAccessTokenDate } from "./access-token-lifecycle";
import { settingsAccessTokenTableMessages as messages } from "./settings-access-token-table.messages";

export function SettingsAccessTokenTable({
  tokens,
  canRevoke,
  neverUsedLabel,
  revokedLabel,
  revokeLabel,
  onRevoke,
  revokePending,
  onEdit,
  editLabel,
}: {
  tokens: readonly AccessTokenSummary[];
  canRevoke: boolean;
  neverUsedLabel: string;
  revokedLabel: string;
  revokeLabel: string;
  onRevoke: (token: AccessTokenSummary) => void;
  revokePending: boolean;
  onEdit?: (token: AccessTokenSummary) => void;
  editLabel?: string;
}) {
  const intl = useIntl();

  return (
    <Table frame="outline" stackBelow="medium">
      <TableHeader background="muted">
        <TableRow>
          <TableHead width="quarter">
            <FormattedMessage {...messages.columnName} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnPrefix} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnPermissions} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnLastUsed} />
          </TableHead>
          <TableHead align="end">
            <FormattedMessage {...messages.columnActions} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tokens.map((token) => (
          <TableRow key={token.id}>
            <TableRowHeader overflow="wrap">
              <Text size="small" weight="medium" tone="content">
                {token.name}
              </Text>
              {token.revokedAt ? <StatusBadge status="stopped">{revokedLabel}</StatusBadge> : null}
            </TableRowHeader>
            <TableCell
              label={<FormattedMessage {...messages.columnPrefix} />}
              mono
              overflow="nowrap"
              tone="subtle"
            >
              <FormattedMessage
                {...messages.startsWithPrefix}
                values={{ prefix: token.keyPrefix }}
              />
            </TableCell>
            <TableCell
              label={<FormattedMessage {...messages.columnPermissions} />}
              mono
              overflow="wrap"
              tone="subtle"
            >
              {token.permissions.join(", ")}
            </TableCell>
            <TableCell
              label={<FormattedMessage {...messages.columnLastUsed} />}
              overflow="nowrap"
              tone="subtle"
            >
              <Text numeric="tabular" size="small" tone="subtle">
                {formatAccessTokenDate(intl, token.lastUsedAt, neverUsedLabel)}
              </Text>
            </TableCell>
            <TableCell align="end">
              {!token.revokedAt && (onEdit || canRevoke) ? (
                <Row spacing="0.5u" alignX="end" alignY="center">
                  {onEdit ? (
                    <Button variant="ghost" size="sm" onClick={() => onEdit(token)}>
                      {editLabel}
                    </Button>
                  ) : null}
                  {canRevoke ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      tone="critical"
                      onClick={() => onRevoke(token)}
                      disabled={revokePending}
                    >
                      {revokeLabel}
                    </Button>
                  ) : null}
                </Row>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
