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
import { ArrowSquareOutIcon, PlusIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { useDoneMark } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HYPERLOCALISE_DOCS_ORIGIN } from "@/packages/workspace/connecting-agents/developer-resource-urls";

import type { HyperlabClientKey } from "./key";
import { ApiKeyStatusBadge } from "./key-status-badge";
import { RevokeHyperlabKeyDialog } from "./revoke-key-dialog";
import { KeyDate } from "./showing-dates/key-date";
import { keysSectionMessages as messages } from "./keys-section.messages";

const HYPERLAB_KEY_GUIDE_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/hyperlab#for-developers`;

export function HyperlabKeysSection({
  keys: loaded,
  canWrite,
  onCreate,
  onRevoke,
  onReload,
  flagsLink,
}: {
  keys: Loaded<readonly HyperlabClientKey[]>;
  canWrite: boolean;
  /** Opens the dialog that creates a key. */
  onCreate: () => void;
  onRevoke: (keyId: string) => Promise<unknown>;
  onReload: () => Promise<unknown>;
  flagsLink: ReactNode;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [revoking, setRevoking] = useState<HyperlabClientKey | null>(null);
  const keys = loaded.data;
  const table = useTableLayout("hyperlab-keys");
  const columns: GroupedTableColumn<HyperlabClientKey>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.columnName),
      primary: true,
      sortValue: (key) => key.name,
      cell: (key) => <RowName name={key.name} fullName={key.name} />,
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "compact",
      sortValue: (key) => (key.revokedAt ? 1 : 0),
      cell: (key) => <ApiKeyStatusBadge revoked={key.revokedAt !== null} />,
    },
    {
      id: "prefix",
      label: intl.formatMessage(messages.columnPrefix),
      width: "medium",
      minRem: 9,
      cell: (key) => (
        <CellText tone="subtle" font="mono">
          {key.keyPrefix}…
        </CellText>
      ),
    },
    {
      id: "created",
      label: intl.formatMessage(messages.columnCreated),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: (key) => Date.parse(key.createdAt),
      cell: (key) => <KeyDate value={key.createdAt} />,
    },
    {
      id: "last-used",
      label: intl.formatMessage(messages.columnLastUsed),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: (key) => (key.lastUsedAt ? Date.parse(key.lastUsedAt) : null),
      cell: (key) => <KeyDate value={key.lastUsedAt} />,
    },
  ];
  if (canWrite) {
    columns.push({
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      align: "end",
      width: "narrow",
      cell: (key) =>
        key.revokedAt ? (
          <></>
        ) : (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            tone="critical"
            aria-label={intl.formatMessage(messages.revokeLabel, { name: key.name })}
            onClick={() => setRevoking(key)}
          >
            <FormattedMessage {...messages.revoke} />
          </Button>
        ),
    });
  }

  let body;
  if (loaded.isPending) {
    body = <HyperlabLoadingRows rows={3} />;
  } else if (!keys) {
    body = <HyperlabLoadError error={loaded.error} onRetry={loaded.onRetry} />;
  } else if (keys.length === 0) {
    body = (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={
          <FormattedMessage {...(canWrite ? messages.emptyDescription : messages.emptyReadOnly)} />
        }
        action={
          canWrite ? (
            <Button type="button" size="sm" onClick={onCreate}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.create} />
            </Button>
          ) : null
        }
      />
    );
  } else {
    body = (
      <ListTable
        ariaLabel={intl.formatMessage(messages.tableLabel)}
        columns={columns}
        table={table}
        rows={keys}
        getRowId={(key) => key.id}
        isNewRow={(key) => done.labelAt(key.id) !== null}
      />
    );
  }

  return (
    <Rows tagName="section" spacing="1.5u" data-testid="hyperlab-keys">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.intro} />
      </TypographyP>
      {/* A failed refresh keeps the list, so a revoke dialog stays open over it. */}
      {keys && loaded.error ? (
        <HyperlabLoadError size="compact" error={loaded.error} onRetry={loaded.onRetry} />
      ) : null}
      {body}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.copyNote} />
        </TypographyP>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          {flagsLink}
          <Button
            size="sm"
            variant="link"
            render={<a href={HYPERLAB_KEY_GUIDE_URL} target="_blank" rel="noreferrer" />}
          >
            <FormattedMessage {...messages.guide} />
            <ArrowSquareOutIcon data-icon="inline-end" />
          </Button>
        </Row>
      </Row>
      {revoking ? (
        <RevokeHyperlabKeyDialog
          key={revoking.id}
          apiKey={revoking}
          onRevoke={() => onRevoke(revoking.id)}
          onReload={onReload}
          onClose={() => setRevoking(null)}
          onRevoked={() =>
            done.show(
              intl.formatMessage(messages.revokedToast, { name: revoking.name }),
              revoking.id,
            )
          }
        />
      ) : null}
    </Rows>
  );
}
