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
import type { ReactElement } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { SyncIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { RelativeTime } from "@/components/ui/relative-time";
import { SyncState } from "@/components/ui/sync-state";
import { useAction } from "@/hooks/use-action";
import { joinSentences } from "@/packages/reports/showing-figures/report-format";

import {
  needsReconnecting,
  type MemoryReadFailure,
  type ProviderMemoryFreshness,
} from "./provider-memory";
import { refreshingMemoriesMessages as messages } from "./provider-memory.messages";

const FAILURES: Record<MemoryReadFailure, { state: MessageDescriptor; reason: MessageDescriptor }> =
  {
    "sign-in-expired": { state: messages.signInExpired, reason: messages.reasonSignIn },
    "not-connected": { state: messages.notConnected, reason: messages.reasonNotConnected },
    timeout: { state: messages.couldNotSync, reason: messages.reasonTimeout },
    unreachable: { state: messages.couldNotSync, reason: messages.reasonUnreachable },
    unsupported: { state: messages.couldNotSync, reason: messages.reasonUnsupported },
    other: { state: messages.couldNotSync, reason: messages.reasonOther },
  };

function Freshness({ freshness }: { freshness: ProviderMemoryFreshness }) {
  const { failure, lastSyncedAt } = freshness;
  if (failure) {
    return (
      <SyncState
        status="failed"
        layout="inline"
        detail={
          lastSyncedAt ? (
            <FormattedMessage
              {...messages.lastSynced}
              values={{ time: <RelativeTime inSentence value={lastSyncedAt} /> }}
            />
          ) : undefined
        }
      >
        <FormattedMessage {...FAILURES[failure.cause].state} />
      </SyncState>
    );
  }
  return lastSyncedAt ? (
    <SyncState status="done" layout="inline" detail={<RelativeTime value={lastSyncedAt} />}>
      <FormattedMessage {...messages.synced} />
    </SyncState>
  ) : (
    <SyncState status="queued" layout="inline">
      <FormattedMessage {...messages.notSyncedYet} />
    </SyncState>
  );
}

/**
 * How fresh a memory of a TMS is, why it can't be changed here, and what to do when it could not be
 * read.
 */
export function ProviderMemoryStatus({
  provider,
  externalUrl,
  freshness,
  onRefresh,
  reconnectLink,
}: {
  /** The name of the TMS, such as "Crowdin". */
  provider: string;
  /** The memory's page in the TMS. */
  externalUrl: string | null;
  freshness: ProviderMemoryFreshness;
  /**
   * Reads the memory again. Rejects when that fails, and `freshness` then says why. Leave it out for
   * a stored copy, which nothing reads again.
   */
  onRefresh?: () => Promise<unknown>;
  /** An empty link to the page where people connect a TMS, for those who may do that. */
  reconnectLink?: ReactElement;
}) {
  const intl = useIntl();
  const refreshedMark = useDoneMark();
  const refresh = useAction({
    run: async () => onRefresh?.(),
    onDone: () => refreshedMark.show(intl.formatMessage(messages.refreshed)),
  });
  const { failure, lastSyncedAt } = freshness;
  // Without the memory there is nothing on the page to view or change.
  const isUnread = failure !== null && lastSyncedAt === null;
  const canReconnect = failure !== null && needsReconnecting(failure.cause);

  return (
    <Rows spacing="1u">
      <Row alignX="spaceBetween" alignY="center" spacing="2u" wrap="wrap">
        <Row width="auto" alignY="center" spacing="1u">
          <Freshness freshness={freshness} />
          {refreshedMark.markAt()}
        </Row>
        {onRefresh ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            pending={refresh.isPending}
            onClick={() => refresh.start(undefined)}
          >
            <SyncIcon data-icon="inline-start" />
            <FormattedMessage {...(failure ? messages.tryAgain : messages.refresh)} />
          </Button>
        ) : null}
      </Row>
      {failure ? (
        <FailureNotice
          title={intl.formatMessage(messages.failedTitle, { provider })}
          reason={joinSentences([
            failure.detail?.trim() ||
              intl.formatMessage(FAILURES[failure.cause].reason, { provider }),
            canReconnect && !reconnectLink
              ? intl.formatMessage(messages.askAdmin, { provider })
              : null,
            lastSyncedAt ? intl.formatMessage(messages.outOfDate) : null,
          ])}
          action={
            canReconnect && reconnectLink ? (
              <Button size="sm" render={reconnectLink}>
                <FormattedMessage {...messages.reconnect} />
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {isUnread ? null : (
        <LockedNote
          kind="viewOnly"
          action={
            externalUrl ? (
              <Button
                size="sm"
                variant="ghost"
                render={<a href={externalUrl} target="_blank" rel="noreferrer" />}
              >
                <ArrowSquareOutIcon data-icon="inline-start" />
                <FormattedMessage {...messages.open} values={{ provider }} />
              </Button>
            ) : undefined
          }
        >
          <FormattedMessage
            {...(onRefresh ? messages.editLive : messages.editStored)}
            values={{ provider }}
          />
        </LockedNote>
      )}
    </Rows>
  );
}

/** In place of the entries of a memory that is read live, which stay in the TMS. */
export function ProviderMemoryEntries({ provider }: { provider: string }) {
  return (
    <Empty frame="outline">
      <EmptyHeader>
        <EmptyTitle>
          <FormattedMessage {...messages.entriesTitle} values={{ provider }} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.entriesDescription} values={{ provider }} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
