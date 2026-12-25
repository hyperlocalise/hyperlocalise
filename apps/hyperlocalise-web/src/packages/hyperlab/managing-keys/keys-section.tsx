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

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "@/packages/hyperlab/showing-pages/table";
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
      <HyperlabTable
        headers={[
          <FormattedMessage key="name" {...messages.columnName} />,
          <FormattedMessage key="prefix" {...messages.columnPrefix} />,
          <FormattedMessage key="created" {...messages.columnCreated} />,
          <FormattedMessage key="used" {...messages.columnLastUsed} />,
          <FormattedMessage key="status" {...messages.columnStatus} />,
          <span key="actions" className="relative">
            <VisuallyHidden>
              <FormattedMessage {...messages.columnActions} />
            </VisuallyHidden>
          </span>,
        ]}
      >
        {keys.map((key) => (
          <HyperlabTableRow key={key.id} flash={done.labelAt(key.id) !== null}>
            <HyperlabTableCell>
              <Text tagName="span" weight="medium" breakBehavior="word" size="inherit">
                {key.name}
              </Text>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <code className="font-mono text-xs text-muted-foreground">{key.keyPrefix}…</code>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.createdAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.lastUsedAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <ApiKeyStatusBadge revoked={key.revokedAt !== null} />
            </HyperlabTableCell>
            <HyperlabTableCell align="end">
              {canWrite && !key.revokedAt ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  tone="critical"
                  aria-label={intl.formatMessage(messages.revokeLabel, { name: key.name })}
                  onClick={() => setRevoking(key)}
                >
                  <FormattedMessage {...messages.revoke} />
                </Button>
              ) : null}
            </HyperlabTableCell>
          </HyperlabTableRow>
        ))}
      </HyperlabTable>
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
