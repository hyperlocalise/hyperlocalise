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
import { FloppyDiskIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { connectionDisconnectDialogMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { ConnectionList } from "./connection-list";
import { useDisconnectQuestion } from "./use-disconnect-question";

export type ListedConnection = { id: string; displayName: string; enabled: boolean };

/** Each product has its own words for these. */
export type ConnectionsRowMessages = Record<
  | "rowName"
  | "rowDescription"
  | "fetchFailed"
  | "saveFailed"
  | "enabled"
  | "addConnection"
  | "displayNameLabel"
  | "cancel"
  | "save"
  | "disconnectBody"
  | "disconnectWarning",
  MessageDescriptor
>;

export type NewConnection = { displayName: string; key: string };

export type ConnectionsRowProps<Connection extends ListedConnection> = {
  logo: ReactNode;
  connections: readonly Connection[];
  isLoading: boolean;
  isError: boolean;
  /** False shows the connections without a way to change them. */
  canManage: boolean;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: (connectionId: string) => Promise<void>;
};

/**
 * The row of a product that can have several connections, each with a name and a key. It lists
 * them, adds one and removes one.
 */
export function ConnectionsRow<Connection extends ListedConnection>({
  logo,
  connections,
  isLoading,
  isError,
  canManage,
  messages,
  failure,
  suggestedName = "",
  startsExpanded = false,
  banner,
  renderDetails,
  renderActions,
  renderKeyField,
  onExpandedChange,
  onAdd,
  onDisconnect,
}: ConnectionsRowProps<Connection> & {
  messages: ConnectionsRowMessages;
  failure: FailureNoticeState;
  suggestedName?: string;
  startsExpanded?: boolean;
  /** Above the connections. */
  banner?: ReactNode;
  renderDetails?: (connection: Connection) => ReactNode;
  /** Before the button that disconnects. */
  renderActions?: (connection: Connection) => ReactNode;
  renderKeyField: (field: {
    value: string;
    disabled: boolean;
    onValueChange: (key: string) => void;
  }) => ReactNode;
  onExpandedChange?: (expanded: boolean) => void;
  /** Resolves with the id of the new connection, or rejects with the reason. */
  onAdd: (connection: NewConnection) => Promise<string>;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const emptyForm = { displayName: suggestedName, key: "" };
  const [expanded, setExpanded] = useState(startsExpanded);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<NewConnection>(emptyForm);
  const isConnected = connections.length > 0;

  function closeForm() {
    setAdding(false);
    setForm(emptyForm);
  }

  const add = useAction({
    onStart: failure.clear,
    run: onAdd,
    onDone: (connectionId) => {
      closeForm();
      done.show(intl.formatMessage(doneMarkMessages.added), connectionId);
    },
    onFail: (_connection, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });
  const disconnectQuestion = useDisconnectQuestion({
    service: intl.formatMessage(messages.rowName),
    description: <FormattedMessage {...messages.disconnectBody} />,
    warning: <FormattedMessage {...messages.disconnectWarning} />,
    onStart: failure.clear,
    onDisconnect,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.disconnected)),
  });
  const isFormDisabled = add.isPending;

  return (
    <CollapsibleIntegrationRow
      name={intl.formatMessage(messages.rowName)}
      description={intl.formatMessage(isError ? messages.fetchFailed : messages.rowDescription)}
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={logo}
      isConnected={isConnected}
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={(nextExpanded) => {
        setExpanded(nextExpanded);
        onExpandedChange?.(nextExpanded);
        if (!nextExpanded) {
          closeForm();
        } else if (!isConnected) {
          setAdding(true);
        }
      }}
      isLoading={isLoading}
    >
      <Rows spacing="3u">
        {banner}
        {isConnected ? (
          <ConnectionList
            connections={connections}
            done={done}
            renderDetails={renderDetails}
            renderActions={(connection) => (
              <>
                {connection.enabled ? (
                  <StatusBadge status="done">
                    <FormattedMessage {...messages.enabled} />
                  </StatusBadge>
                ) : null}
                {renderActions?.(connection)}
                <EditOnly>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disconnectQuestion.isPending}
                    aria-label={intl.formatMessage(connectionDisconnectDialogMessages.label, {
                      name: connection.displayName,
                    })}
                    onClick={() => disconnectQuestion.ask(connection)}
                  >
                    <LinkBreakIcon />
                  </Button>
                </EditOnly>
              </>
            )}
          />
        ) : null}

        {isConnected && !adding ? (
          <EditOnly>
            <Row spacing="0" alignX="end">
              <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
                <FormattedMessage {...messages.addConnection} />
              </Button>
            </Row>
          </EditOnly>
        ) : (
          <Box display="grid" spacing="1.5u">
            <Field>
              <FieldLabel>
                <FormattedMessage {...messages.displayNameLabel} />
              </FieldLabel>
              <Input
                value={form.displayName}
                disabled={isFormDisabled}
                onChange={(event) => {
                  const displayName = event.target.value;
                  setForm((current) => ({ ...current, displayName }));
                }}
              />
            </Field>
            {renderKeyField({
              value: form.key,
              disabled: isFormDisabled,
              onValueChange: (key) => setForm((current) => ({ ...current, key })),
            })}
            <Row spacing="1u" alignX="end" width="auto">
              {isConnected ? (
                <Button type="button" variant="ghost" disabled={add.isPending} onClick={closeForm}>
                  <FormattedMessage {...messages.cancel} />
                </Button>
              ) : null}
              <Button type="button" disabled={isFormDisabled} onClick={() => add.start(form)}>
                <FloppyDiskIcon />
                <FormattedMessage {...messages.save} />
              </Button>
            </Row>
          </Box>
        )}
      </Rows>
      {disconnectQuestion.dialog}
    </CollapsibleIntegrationRow>
  );
}
