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

import { FormattedMessage, useIntl } from "react-intl";
import { siBitbucket } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { PanelActions } from "@/packages/integrations/browsing-integrations/panel-actions";
import { SignInWindowBlocked } from "@/packages/integrations/browsing-integrations/sign-in-window-blocked";

import { bitbucketConnectionPanelMessages as messages } from "./bitbucket-connection-panel.messages";

export type BitbucketConnection = {
  connected: boolean;
  needsReconnect: boolean;
  /** The person who connected it is no longer in the workspace. */
  connectorLeft: boolean;
  accountName: string | null;
};

/**
 * Bitbucket Cloud for the whole workspace: an admin signs in once and every project sync uses
 * that account, with nobody signed in.
 */
export function BitbucketConnectionPanel({
  connection,
  isLoading,
  isError,
  canManage,
  expanded,
  onExpandedChange,
  onConnect,
  onDisconnect,
  syncs,
}: {
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  /** Null when this person can't see it. */
  connection: BitbucketConnection | null;
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Opens the sign-in. Rejects with `SignInWindowBlocked`, or with the reason. */
  onConnect: () => Promise<void>;
  /** Rejects with the reason. */
  onDisconnect: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const isConnected = Boolean(connection?.connected) && !connection?.needsReconnect;

  const connect = useAction({
    onStart: failure.clear,
    run: () => onConnect(),
    onFail: (_input: void, error) => {
      if (error instanceof SignInWindowBlocked) {
        failure.show(intl.formatMessage(messages.popupBlocked));
      } else {
        failure.show(intl.formatMessage(messages.connectFailed), error);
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

  const description = isError
    ? intl.formatMessage(messages.loadError)
    : connection?.connectorLeft
      ? intl.formatMessage(messages.connectorLeftDescription)
      : connection?.needsReconnect
        ? intl.formatMessage(messages.reconnectDescription)
        : isConnected
          ? connection?.accountName
            ? intl.formatMessage(messages.connectedAsDescription, {
                account: connection.accountName,
              })
            : intl.formatMessage(messages.connectedDescription)
          : intl.formatMessage(messages.description);

  return (
    <IntegrationRow
      syncs={syncs}
      name={intl.formatMessage(messages.name)}
      description={description}
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<SimpleBrandIcon icon={siBitbucket} colored />}
      state={connection?.needsReconnect ? "sign-in-expired" : isConnected ? "connected" : null}
      action={!canManage ? "view-only" : isConnected ? "manage" : "connect"}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      onConnect={() => connect.start()}
      isConnecting={connect.isPending}
      isLoading={isLoading}
    >
      <Rows spacing="2u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.sharedHint} />
        </TypographyP>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.disconnectHint} />
        </TypographyP>
        <PanelActions
          disconnect={
            <Button
              type="button"
              variant="outline"
              pending={disconnect.isPending}
              pendingLabel={<FormattedMessage {...messages.disconnecting} />}
              onClick={() => disconnect.start()}
            >
              <FormattedMessage {...messages.disconnect} />
            </Button>
          }
        />
      </Rows>
    </IntegrationRow>
  );
}
