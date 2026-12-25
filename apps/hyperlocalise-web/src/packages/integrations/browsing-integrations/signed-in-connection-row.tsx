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
"use client";

import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { useAction } from "@/hooks/use-action";

import { IntegrationRow } from "./integration-row";
import { ReconnectHint } from "./reconnect-hint";
import { reconnectHintMessages } from "./reconnect-hint.messages";
import type { ConnectionPanelProps } from "./service-connection";
import { SignInWindowBlocked } from "./sign-in-window-blocked";

/** Each product has its own words for these. */
type SignedInConnectionMessages = Record<
  "loadErrorDescription" | "authorizeUrlFailedToast" | "disconnect" | "disconnectFailed",
  MessageDescriptor
> & {
  /** Left out for a product whose sign-in page takes the place of this one. */
  popupBlockedToast?: MessageDescriptor;
  /** What Disconnect says while it works. */
  disconnecting?: MessageDescriptor;
};

export type SignedInConnectionProps = ConnectionPanelProps & {
  /** Opens the product's sign-in. Rejects with `SignInWindowBlocked`, or with the reason. */
  onConnect: () => Promise<void>;
  /** Rejects with the reason, if known. */
  onDisconnect: () => Promise<void>;
};

/** The row of a product that people connect by signing in to it. */
export function SignedInConnectionRow({
  service,
  connection,
  canManage,
  expanded,
  messages,
  iconMuted,
  action,
  children,
  onExpandedChange,
  onConnect,
  onDisconnect,
  syncs,
}: SignedInConnectionProps & {
  messages: SignedInConnectionMessages;
  iconMuted?: boolean;
  /** A button before Disconnect. */
  action?: ReactNode;
  /** What the connection gives access to. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const { isConnected, needsReauthorization } = connection;

  const connect = useAction({
    onStart: failure.clear,
    run: () => onConnect(),
    onFail: (_input: void, error) => {
      if (error instanceof SignInWindowBlocked && messages.popupBlockedToast) {
        failure.show(intl.formatMessage(messages.popupBlockedToast));
      } else {
        failure.show(intl.formatMessage(messages.authorizeUrlFailedToast), error);
      }
    },
  });
  const disconnect = useAction({
    onStart: failure.clear,
    run: () => onDisconnect(),
    onDone: () => {
      onExpandedChange(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.disconnectFailed), error),
  });

  return (
    <IntegrationRow
      syncs={syncs}
      name={service.name}
      description={
        connection.isError
          ? intl.formatMessage(messages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(reconnectHintMessages.reconnectHint, {
                providerName: service.name,
              })
            : service.detail
      }
      loadFailed={connection.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={service.logo}
      iconMuted={iconMuted}
      state={needsReauthorization ? "sign-in-expired" : isConnected ? "connected" : null}
      action={!canManage ? "view-only" : isConnected ? "manage" : "connect"}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      onConnect={() => connect.start()}
      isConnecting={connect.isPending}
      isLoading={connection.isLoading}
    >
      {connection.isLoading ? (
        <Skeleton shape="control" height={16} />
      ) : (
        <Rows spacing="2u">
          {needsReauthorization ? <ReconnectHint name={service.name} /> : null}
          {children}
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {action}
            {isConnected && canManage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                pending={disconnect.isPending}
                pendingLabel={
                  messages.disconnecting ? (
                    <FormattedMessage {...messages.disconnecting} />
                  ) : undefined
                }
                onClick={() => disconnect.start()}
              >
                <FormattedMessage {...messages.disconnect} />
              </Button>
            ) : null}
          </Row>
        </Rows>
      )}
    </IntegrationRow>
  );
}
