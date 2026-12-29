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
import { ListToolbar } from "@/components/ui/list-toolbar";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Text } from "@/components/ui/typography";

import { formatKeyDate, type ApiKey } from "./api-keys";
import { settingsAccessTokenTableMessages as messages } from "./api-keys-table.messages";

/** The personal keys of a workspace. A revoked key stays without its actions. */
export function ApiKeysTable({
  tokens,
  done,
  revokedMarkAt,
  canRevoke,
  neverUsedLabel,
  revokedLabel,
  revokeLabel,
  onRevoke,
  onEdit,
  editLabel,
}: {
  tokens: readonly ApiKey[];
  /** What just worked, by token id. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by token id. */
  revokedMarkAt?: (tokenId: string) => ReactNode;
  canRevoke: boolean;
  neverUsedLabel: string;
  revokedLabel: string;
  revokeLabel: string;
  onRevoke: (token: ApiKey) => void;
  onEdit?: (token: ApiKey) => void;
  editLabel?: string;
}) {
  const intl = useIntl();
  const table = useTableLayout("personal-api-keys");
  const columns: GroupedTableColumn<ApiKey>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.columnName),
      primary: true,
      sortValue: (token) => token.name,
      cell: (token) => (
        <RowName
          name={token.name}
          fullName={token.name}
          mark={
            revokedMarkAt?.(token.id) ??
            done?.markAt(token.id) ??
            (token.revokedAt ? <StatusBadge status="stopped">{revokedLabel}</StatusBadge> : null)
          }
        />
      ),
    },
    {
      id: "prefix",
      label: intl.formatMessage(messages.columnPrefix),
      width: "compact",
      cell: (token) => (
        <Text tagName="span" font="mono" size="xsmall" tone="subtle">
          {token.keyPrefix}…
        </Text>
      ),
    },
    {
      id: "permissions",
      label: intl.formatMessage(messages.columnPermissions),
      kind: "number",
      width: "text",
      minRem: 9,
      sortValue: (token) => token.permissions.length,
      cell: (token) => (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <Text
                tagName="span"
                display="block"
                lineClamp={1}
                font="mono"
                size="xsmall"
                tone="subtle"
              />
            }
          >
            {token.permissions.join(", ")}
          </TooltipTrigger>
          <TooltipContent>{token.permissions.join(", ")}</TooltipContent>
        </Tooltip>
      ),
    },
    {
      id: "last-used",
      label: intl.formatMessage(messages.columnLastUsed),
      kind: "date",
      width: "compact",
      sortValue: (token) => (token.lastUsedAt ? Date.parse(token.lastUsedAt) : null),
      cell: (token) => formatKeyDate(intl, token.lastUsedAt, neverUsedLabel),
    },
  ];
  if (onEdit || canRevoke) {
    columns.push({
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      width: "medium",
      align: "end",
      cell: (token) =>
        token.revokedAt || revokedMarkAt?.(token.id) ? (
          <></>
        ) : (
          <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
            {onEdit ? (
              <Button variant="ghost" size="xs" onClick={() => onEdit(token)}>
                {editLabel}
              </Button>
            ) : null}
            {canRevoke ? (
              <Button variant="ghost" size="xs" tone="critical" onClick={() => onRevoke(token)}>
                {revokeLabel}
              </Button>
            ) : null}
          </Row>
        ),
    });
  }

  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(messages.tableLabel)}
        columns={columns}
        table={table}
        things="keys"
        rows={tokens}
        getRowId={(token) => token.id}
      />
    </Rows>
  );
}
