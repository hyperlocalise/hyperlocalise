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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { statusSortValue } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import type { HyperlabClientKey } from "@/packages/hyperlab/managing-keys/key";
import { ApiKeyStatusBadge } from "@/packages/hyperlab/managing-keys/key-status-badge";
import { ViewHyperlabFlagsLink } from "../../hyperlab/_components/hyperlab-keys";
import { keysSectionMessages } from "@/packages/hyperlab/managing-keys/keys-section.messages";
import { keyWordsMessages } from "@/packages/hyperlab/managing-keys/key-words.messages";
import { formatKeyDate, type ApiKey } from "@/packages/workspace/managing-api-keys/api-keys";
import { allApiKeysTableMessages as messages } from "./all-api-keys-table.messages";
import { apiKeysPageContentMessages } from "@/packages/workspace/managing-api-keys/api-keys.messages";

type KeyRow = { kind: "token"; item: ApiKey } | { kind: "hyperlab"; item: HyperlabClientKey };

/** Personal access tokens and Hyperlab keys together, newest first. */
export function AllApiKeysTable({
  organizationSlug,
  tokens,
  done,
  revokedMarkAt,
  hyperlabKeys,
  canRevokeHyperlabKeys,
  onEditToken,
  onRevokeToken,
  onRevokeHyperlabKey,
}: {
  organizationSlug: string;
  tokens: readonly ApiKey[];
  /** What just worked, by token id. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by token id. */
  revokedMarkAt?: (tokenId: string) => ReactNode;
  hyperlabKeys: readonly HyperlabClientKey[];
  canRevokeHyperlabKeys: boolean;
  onEditToken: (token: ApiKey) => void;
  onRevokeToken: (token: ApiKey) => void;
  onRevokeHyperlabKey: (key: HyperlabClientKey) => void;
}) {
  const intl = useIntl();
  const table = useTableLayout("all-api-keys");
  const rows: KeyRow[] = [
    ...tokens.map((token) => ({ kind: "token" as const, item: token })),
    ...hyperlabKeys.map((key) => ({ kind: "hyperlab" as const, item: key })),
  ].sort((left, right) => right.item.createdAt.localeCompare(left.item.createdAt));
  const activeCount = rows.filter((row) => row.item.revokedAt === null).length;
  const revokedMarkOf = (row: KeyRow) =>
    row.kind === "token" ? revokedMarkAt?.(row.item.id) : null;
  const isRevoked = (row: KeyRow) => Boolean(revokedMarkOf(row)) || row.item.revokedAt !== null;
  const typeOf = (row: KeyRow) =>
    intl.formatMessage(row.kind === "token" ? messages.typeToken : messages.typeHyperlab);

  const columns: GroupedTableColumn<KeyRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(keysSectionMessages.columnName),
      primary: true,
      sortValue: (row) => row.item.name,
      cell: (row) => (
        <RowName
          name={row.item.name}
          fullName={row.item.name}
          mark={revokedMarkOf(row) ?? (row.kind === "token" ? done?.markAt(row.item.id) : null)}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(keysSectionMessages.columnStatus),
      kind: "status",
      width: "narrow",
      sortValue: (row) => statusSortValue(isRevoked(row) ? "stopped" : "done"),
      cell: (row) => <ApiKeyStatusBadge revoked={isRevoked(row)} />,
    },
    {
      id: "type",
      label: intl.formatMessage(messages.columnType),
      width: "medium",
      sortValue: typeOf,
      cell: typeOf,
    },
    {
      id: "prefix",
      label: intl.formatMessage(keysSectionMessages.columnPrefix),
      width: "compact",
      cell: (row) => (
        <Text tagName="span" font="mono" size="xsmall" tone="subtle">
          {row.item.keyPrefix}…
        </Text>
      ),
    },
    {
      id: "last-used",
      label: intl.formatMessage(keysSectionMessages.columnLastUsed),
      kind: "date",
      width: "compact",
      sortValue: (row) => (row.item.lastUsedAt ? Date.parse(row.item.lastUsedAt) : null),
      cell: (row) =>
        formatKeyDate(intl, row.item.lastUsedAt, intl.formatMessage(keyWordsMessages.neverUsed)),
    },
    {
      id: "actions",
      label: intl.formatMessage(keysSectionMessages.columnActions),
      hideLabel: true,
      actions: true,
      width: "medium",
      align: "end",
      cell: (row) =>
        isRevoked(row) || (row.kind === "hyperlab" && !canRevokeHyperlabKeys) ? (
          <></>
        ) : (
          <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
            {row.kind === "token" ? (
              <Button type="button" size="xs" variant="ghost" onClick={() => onEditToken(row.item)}>
                <FormattedMessage {...apiKeysPageContentMessages.edit} />
              </Button>
            ) : null}
            <Button
              type="button"
              size="xs"
              variant="ghost"
              tone="critical"
              aria-label={intl.formatMessage(keysSectionMessages.revokeLabel, {
                name: row.item.name,
              })}
              onClick={() =>
                row.kind === "token" ? onRevokeToken(row.item) : onRevokeHyperlabKey(row.item)
              }
            >
              <FormattedMessage {...keysSectionMessages.revoke} />
            </Button>
          </Row>
        ),
    },
  ];

  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(messages.tableLabel)}
        columns={columns}
        table={table}
        things="keys"
        rows={rows}
        getRowId={(row) => `${row.kind}:${row.item.id}`}
        isNewRow={(row) => row.kind === "hyperlab" && Boolean(done?.labelAt(row.item.id))}
      />
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...messages.summary}
            values={{ total: rows.length, active: activeCount }}
          />
        </Text>
        <ViewHyperlabFlagsLink organizationSlug={organizationSlug} />
      </Row>
    </Rows>
  );
}
