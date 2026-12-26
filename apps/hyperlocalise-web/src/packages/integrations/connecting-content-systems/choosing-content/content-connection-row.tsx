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

import { useState, type ReactNode } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { PanelActions } from "@/packages/integrations/browsing-integrations/panel-actions";
import type { ConnectedService } from "@/packages/integrations/browsing-integrations/service-connection";
import { useDisconnectQuestion } from "@/packages/integrations/listing-connections/use-disconnect-question";

/** What each content system tells us about its connection. */
export type ContentConnection = {
  id: string;
  displayName: string;
  validationStatus: string;
  /** Why the token doesn't work. */
  validationMessage: string | null;
  /** The end of the saved token. */
  maskedTokenSuffix: string | null;
};

export type ContentConnectionProps<Connection extends ContentConnection> = {
  service: ConnectedService;
  connection: Connection | null;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  isLoading: boolean;
  isError: boolean;
  /** False shows the connection without a way to change it. */
  canManage: boolean;
  /** False while the app can't send yet, such as before the member's sign-in is loaded. */
  isReady: boolean;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: () => Promise<void>;
};

/** The row of a content system. The fields are its own, saving and disconnecting is the same. */
export function ContentConnectionRow<Connection extends ContentConnection>({
  service,
  connection,
  syncs,
  isLoading,
  isError,
  canManage,
  isReady,
  messages,
  failure,
  canSave,
  children,
  onSave,
  onDisconnect,
  onDisconnected,
}: ContentConnectionProps<Connection> & {
  messages: Record<
    | "fetchConnectionsFailed"
    | "maskedToken"
    | "saveConnection"
    | "saveFailed"
    | "disconnect"
    | "disconnectBody"
    | "disconnectWarning",
    MessageDescriptor
  >;
  failure: FailureNoticeState;
  /** False hides Save until the content is loaded. */
  canSave: boolean;
  children: ReactNode;
  onSave: () => Promise<void>;
  onDisconnected: () => void;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [expanded, setExpanded] = useState(false);
  const isConnected = connection?.validationStatus === "valid";
  const save = useAction({
    onStart: failure.clear,
    run: () => onSave(),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved), "save"),
    onFail: (_input: void, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });
  const disconnectQuestion = useDisconnectQuestion({
    service: service.name,
    description: <FormattedMessage {...messages.disconnectBody} />,
    warning: <FormattedMessage {...messages.disconnectWarning} />,
    onStart: failure.clear,
    onDisconnect: () => onDisconnect(),
    onDone: () => {
      onDisconnected();
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  return (
    <CollapsibleIntegrationRow
      name={service.name}
      description={isError ? intl.formatMessage(messages.fetchConnectionsFailed) : service.detail}
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={service.logo}
      syncs={syncs}
      isConnected={isConnected}
      state={
        isConnected
          ? "connected"
          : connection?.validationStatus === "invalid"
            ? "key-refused"
            : connection?.validationStatus === "needs_reauthorization"
              ? "sign-in-expired"
              : null
      }
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={isLoading}
    >
      <Rows spacing="2u">
        {connection && !isConnected && connection.validationMessage ? (
          <Badge variant="destructive">{connection.validationMessage}</Badge>
        ) : null}
        {connection?.maskedTokenSuffix ? (
          <Text tone="subtle" size="small">
            <FormattedMessage
              {...messages.maskedToken}
              values={{ suffix: connection.maskedTokenSuffix }}
            />
          </Text>
        ) : null}
        {children}
        <EditOnly>
          <PanelActions
            disconnect={
              connection ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isReady || disconnectQuestion.isPending}
                  onClick={() => disconnectQuestion.ask(connection)}
                >
                  <FormattedMessage {...messages.disconnect} />
                </Button>
              ) : null
            }
          >
            {canSave ? (
              <Button
                type="button"
                disabled={!isReady || save.isPending}
                done={done.labelAt("save")}
                onClick={() => save.start()}
              >
                <FloppyDiskIcon />
                <FormattedMessage {...messages.saveConnection} />
              </Button>
            ) : null}
          </PanelActions>
        </EditOnly>
      </Rows>
      {disconnectQuestion.dialog}
    </CollapsibleIntegrationRow>
  );
}
