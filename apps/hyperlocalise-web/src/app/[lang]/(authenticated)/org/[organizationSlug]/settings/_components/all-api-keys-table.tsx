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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import type { HyperlabClientKey } from "../../hyperlab/_components/hyperlab-api";
import { ApiKeyStatusBadge, ViewHyperlabFlagsLink } from "../../hyperlab/_components/hyperlab-keys";
import { hyperlabKeysMessages } from "../../hyperlab/_components/hyperlab-keys.messages";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "../../hyperlab/_components/hyperlab-ui";
import { formatAccessTokenDate, type AccessTokenSummary } from "./access-token-lifecycle";
import { allApiKeysTableMessages as messages } from "./all-api-keys-table.messages";
import { apiKeysPageContentMessages } from "./api-keys-page-content.messages";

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
  tokens: readonly AccessTokenSummary[];
  /** What just worked, by token id. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by token id. */
  revokedMarkAt?: (tokenId: string) => ReactNode;
  hyperlabKeys: readonly HyperlabClientKey[];
  canRevokeHyperlabKeys: boolean;
  onEditToken: (token: AccessTokenSummary) => void;
  onRevokeToken: (token: AccessTokenSummary) => void;
  onRevokeHyperlabKey: (key: HyperlabClientKey) => void;
}) {
  const intl = useIntl();
  const rows = [
    ...tokens.map((token) => ({ kind: "token" as const, item: token })),
    ...hyperlabKeys.map((key) => ({ kind: "hyperlab" as const, item: key })),
  ].sort((left, right) => right.item.createdAt.localeCompare(left.item.createdAt));
  const activeCount = rows.filter((row) => row.item.revokedAt === null).length;

  return (
    <Rows spacing="1.5u">
      <HyperlabTable
        headers={[
          <FormattedMessage key="name" {...hyperlabKeysMessages.columnName} />,
          <FormattedMessage key="type" {...hyperlabKeysMessages.columnType} />,
          <FormattedMessage key="prefix" {...hyperlabKeysMessages.columnPrefix} />,
          <FormattedMessage key="used" {...hyperlabKeysMessages.columnLastUsed} />,
          <FormattedMessage key="status" {...hyperlabKeysMessages.columnStatus} />,
          <span key="actions" className="relative">
            <VisuallyHidden>
              <FormattedMessage {...hyperlabKeysMessages.columnActions} />
            </VisuallyHidden>
          </span>,
        ]}
      >
        {rows.map((row) => {
          const revokedMark = row.kind === "token" ? revokedMarkAt?.(row.item.id) : null;
          const canRevoke =
            !revokedMark &&
            row.item.revokedAt === null &&
            (row.kind === "token" || canRevokeHyperlabKeys);
          return (
            <HyperlabTableRow
              key={`${row.kind}:${row.item.id}`}
              flash={row.kind === "hyperlab" && Boolean(done?.labelAt(row.item.id))}
            >
              <HyperlabTableCell>
                <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                  <Text tagName="span" weight="medium" breakBehavior="word" size="inherit">
                    {row.item.name}
                  </Text>
                  {revokedMark ?? (row.kind === "token" ? done?.markAt(row.item.id) : null)}
                </Row>
              </HyperlabTableCell>
              <HyperlabTableCell>
                <FormattedMessage
                  {...(row.kind === "token" ? messages.typeToken : messages.typeHyperlab)}
                />
              </HyperlabTableCell>
              <HyperlabTableCell>
                <code className="font-mono text-xs text-muted-foreground">
                  {row.item.keyPrefix}…
                </code>
              </HyperlabTableCell>
              <HyperlabTableCell>
                <span className="whitespace-nowrap tabular-nums">
                  {formatAccessTokenDate(
                    intl,
                    row.item.lastUsedAt,
                    intl.formatMessage(hyperlabKeysMessages.neverUsed),
                  )}
                </span>
              </HyperlabTableCell>
              <HyperlabTableCell>
                <ApiKeyStatusBadge revoked={Boolean(revokedMark) || row.item.revokedAt !== null} />
              </HyperlabTableCell>
              <HyperlabTableCell align="end" overflow="nowrap">
                {row.kind === "token" && canRevoke ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onEditToken(row.item)}
                  >
                    <FormattedMessage {...apiKeysPageContentMessages.edit} />
                  </Button>
                ) : null}
                {canRevoke ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    tone="critical"
                    aria-label={intl.formatMessage(hyperlabKeysMessages.revokeLabel, {
                      name: row.item.name,
                    })}
                    onClick={() =>
                      row.kind === "token" ? onRevokeToken(row.item) : onRevokeHyperlabKey(row.item)
                    }
                  >
                    <FormattedMessage {...hyperlabKeysMessages.revoke} />
                  </Button>
                ) : null}
              </HyperlabTableCell>
            </HyperlabTableRow>
          );
        })}
      </HyperlabTable>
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
