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
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, WarningIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { MemoryRecord } from "@/api/routes/memory/memory.schema";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RelativeTime } from "@/components/ui/relative-time";
import { StatusDot } from "@/components/ui/status-dot";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { providerLabel } from "../../_components/memory-list";
import { tmProviderBannerMessages as messages } from "./tm-provider-banner.messages";

type SyncReason = "connection" | "timeout" | "unreachable" | "unsupported" | "other";

export type ProviderSyncStatus = {
  /** The last time the memory was read from its provider. Null when that is not known. */
  lastSyncedAt: string | null;
  failure: {
    at: string | null;
    reason: SyncReason;
    /** What the sync recorded, for a stored memory. */
    detail?: string | null;
  } | null;
};

const REASONS = {
  connection: messages.reasonConnection,
  timeout: messages.reasonTimeout,
  unreachable: messages.reasonUnreachable,
  unsupported: messages.reasonUnsupported,
  other: messages.reasonOther,
} satisfies Record<SyncReason, unknown>;

/** Why go-svc could not read a memory from its TMS (`tmsFailure`). */
export function syncReason(error: unknown): SyncReason {
  const cause = error instanceof GoSvcClientError ? error : (error as Error | null)?.cause;
  if (!(cause instanceof GoSvcClientError)) return "other";
  if (cause.code === "tms_provider_unsupported") return "unsupported";
  if (cause.code === "tms_timeout") return "timeout";
  // The TMS refused the credentials, or there are none that work.
  if (cause.status === 409) return "connection";
  if (cause.code.startsWith("tms_")) return "unreachable";
  return "other";
}

/**
 * The state of a stored provider memory comes from its record. A live one is read from the TMS each
 * time its page loads, so the page's own request is its sync.
 */
export function providerSyncStatus(input: {
  isLive: boolean;
  memory:
    | Pick<MemoryRecord, "syncState" | "lastSyncedAt" | "lastSyncErrorAt" | "lastSyncErrorMessage">
    | undefined;
  query: { dataUpdatedAt: number; error: unknown; errorUpdatedAt: number };
}): ProviderSyncStatus {
  const { isLive, memory, query } = input;
  if (isLive) {
    return {
      lastSyncedAt: query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toISOString() : null,
      failure: query.error
        ? { at: new Date(query.errorUpdatedAt).toISOString(), reason: syncReason(query.error) }
        : null,
    };
  }
  const lastSyncedAt = memory?.lastSyncedAt ?? null;
  const failedAt = memory?.lastSyncErrorAt ?? null;
  // A sync that worked after the failure clears it.
  const failed =
    memory?.syncState === "error" ||
    (failedAt !== null &&
      (lastSyncedAt === null || Date.parse(failedAt) > Date.parse(lastSyncedAt)));
  return {
    lastSyncedAt,
    failure: failed
      ? { at: failedAt, reason: "other", detail: memory?.lastSyncErrorMessage }
      : null,
  };
}

/** The provider's name, from the memory or, when it could not be read, from a live memory's id. */
export function useMemoryProviderName(memoryId: string, memory: MemoryRecord | undefined) {
  const intl = useIntl();
  const kind = memory?.externalProviderKind ?? parseLiveProviderMemoryId(memoryId)?.providerKind;
  return kind ? providerLabel(kind) : intl.formatMessage(messages.providerFallback);
}

/** Where a provider memory comes from, how fresh it is, and what to do when it cannot be read. */
export function TmProviderBanner({
  organizationSlug,
  memoryId,
  provider,
  externalUrl,
  status,
  canReconnect,
  refreshing,
}: {
  organizationSlug: string;
  memoryId: string;
  provider: string;
  externalUrl: string | null;
  status: ProviderSyncStatus;
  /** Whether the person may change the workspace's integrations. */
  canReconnect: boolean;
  refreshing: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const isLive = Boolean(parseLiveProviderMemoryId(memoryId));
  const { failure, lastSyncedAt } = status;

  const refresh = async () => {
    const queryKey = translationMemoryQueryKey(organizationSlug, memoryId);
    await queryClient.refetchQueries({ queryKey, exact: true });
    // The banner itself says when the refresh failed.
    if (queryClient.getQueryState(queryKey)?.status === "success") {
      toast.success(intl.formatMessage(messages.refreshed));
    }
  };

  const actions = (
    <Row width="auto" alignY="center" spacing="1u" wrap="wrap">
      {externalUrl ? (
        <Button
          size="sm"
          variant="ghost"
          render={<a href={externalUrl} target="_blank" rel="noreferrer" />}
        >
          <ArrowSquareOutIcon data-icon="inline-start" />
          <FormattedMessage {...messages.open} values={{ provider }} />
        </Button>
      ) : null}
      {/* Nothing reads a stored copy again, so only a live memory can be refreshed. */}
      {isLive ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          pending={refreshing}
          onClick={() => void refresh()}
        >
          <ArrowsClockwiseIcon data-icon="inline-start" />
          <FormattedMessage {...messages.refresh} />
        </Button>
      ) : null}
      {failure?.reason === "connection" && canReconnect ? (
        <Button size="sm" render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}>
          <FormattedMessage {...messages.reconnect} />
        </Button>
      ) : null}
    </Row>
  );

  if (failure) {
    return (
      <Alert intent="warning" appearance="muted" announce="polite" data-testid="memory-sync-failed">
        <WarningIcon />
        <Row alignX="spaceBetween" alignY="center" spacing="2u" collapseBelow="small">
          <Box display="flex" flexDirection="column" spacing="0.5u">
            <AlertTitle>
              <Text tagName="span" size="small" weight="medium">
                {failure.at ? (
                  <FormattedMessage
                    {...messages.failedTitle}
                    values={{ time: <RelativeTime value={failure.at} /> }}
                  />
                ) : (
                  <FormattedMessage {...messages.failedNow} values={{ provider }} />
                )}
              </Text>
            </AlertTitle>
            <AlertDescription>
              <Sentences>
                {failure.detail?.trim() || (
                  <FormattedMessage {...REASONS[failure.reason]} values={{ provider }} />
                )}
                {lastSyncedAt ? <FormattedMessage {...messages.outOfDate} /> : null}
                {lastSyncedAt ? (
                  <FormattedMessage
                    {...messages.lastSuccess}
                    values={{
                      time: intl.formatDate(lastSyncedAt, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    }}
                  />
                ) : null}
                {failure.reason === "connection" && !canReconnect ? (
                  <FormattedMessage {...messages.askAdmin} values={{ provider }} />
                ) : null}
              </Sentences>
            </AlertDescription>
          </Box>
          {actions}
        </Row>
      </Alert>
    );
  }
  return (
    <Alert intent="neutral" appearance="muted" announce="static" data-testid="memory-sync-status">
      <Row alignX="spaceBetween" alignY="center" spacing="2u" collapseBelow="small">
        <AlertDescription>
          <Row width="auto" alignY="center" spacing="1u">
            <StatusDot tone={lastSyncedAt ? "success" : "neutral"} />
            <Sentences separator=" · ">
              <FormattedMessage
                {...(isLive ? messages.live : messages.synced)}
                values={{ provider }}
              />
              {lastSyncedAt ? (
                <FormattedMessage
                  {...messages.lastSynced}
                  values={{ time: <RelativeTime value={lastSyncedAt} /> }}
                />
              ) : (
                <FormattedMessage {...messages.neverSynced} />
              )}
              <FormattedMessage
                {...(isLive ? messages.liveEdits : messages.syncedEdits)}
                values={{ provider }}
              />
            </Sentences>
          </Row>
        </AlertDescription>
        {actions}
      </Row>
    </Alert>
  );
}

function Sentences({ children, separator = " " }: { children: ReactNode[]; separator?: string }) {
  return (
    <Text tagName="span" size="small">
      {children.filter(Boolean).flatMap((child, index) => (index ? [separator, child] : [child]))}
    </Text>
  );
}

/** In place of the entries of a live memory, which stay in the provider. */
export function TmProviderEntries({ provider }: { provider: string }) {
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
