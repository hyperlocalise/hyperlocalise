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

import { useId, useState, type ReactElement, type ReactNode } from "react";
import { FloppyDiskIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { siGitlab } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { ConnectionDisconnectDialog } from "@/packages/integrations/browsing-integrations/disconnect-dialog";
import { connectionDisconnectDialogMessages as disconnectMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { gitlabServerConnectionPanelMessages as messages } from "./gitlab-server-connection-panel.messages";

const GITLAB_COM_SERVER_URL = "https://gitlab.com";

type GitLabHost = "gitlab.com" | "server";

export type GitLabConnection = {
  id: string;
  /** Its host for a connection without a name of its own. */
  name: string;
  storedName: string | null;
  /** The one that chat and automations use. */
  isDefault: boolean;
  serverUrl: string;
  connectedUsername: string;
  /** How many project syncs use it. */
  syncCount: number;
};

export type GitLabConnectionInput = { name: string; serverUrl: string; accessToken: string };

/** The form is open to add a connection, or to change one. */
type Editing = { mode: "add" } | { mode: "change"; connection: GitLabConnection };

function hostOf(serverUrl: string | null | undefined): GitLabHost {
  return !serverUrl || serverUrl === GITLAB_COM_SERVER_URL ? "gitlab.com" : "server";
}

/** The workspace's connections to GitLab.com and to its own GitLab servers, the default first. */
export function GitLabServerConnectionPanel({
  connections,
  isLoading,
  isError,
  canManage,
  expanded,
  outgoingAddresses,
  renderStatus,
  state,
  onExpandedChange,
  onSave,
  onMakeDefault,
  onDisconnect,
  syncs,
}: {
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  connections: readonly GitLabConnection[];
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  expanded: boolean;
  /** A `GitLabEgressAddresses`, for people who connect a server of their own. */
  outgoingAddresses: ReactElement;
  /** A `GitLabConnectionStatus` with how the connection is doing now. */
  renderStatus: (connection: GitLabConnection) => ReactNode;
  /** How the connections did when they were last tested, or null before that. */
  state: "checking" | "key-refused" | null;
  onExpandedChange: (expanded: boolean) => void;
  /**
   * Checks and saves a connection, a new one when the id is null. Resolves with the id it has, if
   * known, and rejects with the reason.
   */
  onSave: (
    connectionId: string | null,
    input: GitLabConnectionInput,
  ) => Promise<string | undefined>;
  /** Rejects with the reason. */
  onMakeDefault: (connectionId: string) => Promise<void>;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: (connectionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const nameFieldId = useId();
  const hostFieldId = useId();
  const serverUrlFieldId = useId();
  const tokenFieldId = useId();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [hostChoice, setHostChoice] = useState<GitLabHost | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState("");
  // The question still shows its connection while it fades out.
  const [disconnecting, setDisconnecting] = useState<GitLabConnection | null>(null);
  const [asking, setAsking] = useState(false);
  const defaultConnection = connections[0] ?? null;
  // Which connection chat and automations move to once this one is gone: the oldest remaining.
  const nextDefault = connections.find((candidate) => candidate.id !== disconnecting?.id);
  const hostItems: { value: GitLabHost; label: string }[] = [
    { value: "gitlab.com", label: intl.formatMessage(messages.hostGitLabCom) },
    { value: "server", label: intl.formatMessage(messages.hostServer) },
  ];

  const clearForm = () => {
    setEditing(null);
    setName(null);
    setHostChoice(null);
    setServerUrl(null);
    setAccessToken("");
  };

  const save = useAction({
    onStart: failure.clear,
    run: ({ connectionId, input }: { connectionId: string | null; input: GitLabConnectionInput }) =>
      onSave(connectionId, input),
    onDone: (savedId, { connectionId }) => {
      clearForm();
      setAsking(false);
      done.show(
        intl.formatMessage(connectionId ? doneMarkMessages.saved : doneMarkMessages.added),
        savedId,
      );
    },
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const makeDefault = useAction({
    onStart: failure.clear,
    run: onMakeDefault,
    onDone: (_result, connectionId) =>
      done.show(intl.formatMessage(doneMarkMessages.saved), connectionId),
    onFail: (_connectionId, error) =>
      failure.show(intl.formatMessage(messages.defaultFailed), error),
  });

  const remove = useAction({
    onStart: failure.clear,
    run: onDisconnect,
    onDone: (_result, connectionId) => {
      setAsking(false);
      // A Change form open for another connection keeps what was typed.
      if (editing?.mode === "change" && editing.connection.id === connectionId) {
        clearForm();
      }
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const startChange = (connection: GitLabConnection) => {
    setEditing({ mode: "change", connection });
    setName(null);
    setHostChoice(null);
    setServerUrl(null);
    setAccessToken("");
    setAsking(false);
  };

  // GitLab.com or a company's own server is an explicit choice, so a company token is never
  // sent to GitLab.com because an address was left as it was.
  // No host is assumed for a new connection: a token typed before the choice goes nowhere.
  // The live row, so the default-only warning follows a default that moved while the form was open.
  const changing =
    editing?.mode === "change"
      ? (connections.find((candidate) => candidate.id === editing.connection.id) ??
        editing.connection)
      : null;
  const savedHost = changing ? hostOf(changing.serverUrl) : null;
  const host = hostChoice ?? savedHost;
  const savedServerUrl = changing && savedHost === "server" ? changing.serverUrl : "";
  const serverUrlValue = serverUrl ?? savedServerUrl;
  // A connection saved before names starts with an empty field, its host as the placeholder,
  // so the host is never stored as a name that outlives a change of address.
  const nameValue = name ?? changing?.storedName ?? "";
  const namePlaceholder =
    changing && !changing.storedName ? changing.name : intl.formatMessage(messages.namePlaceholder);
  const serverUrlToSave =
    host === "gitlab.com" ? GITLAB_COM_SERVER_URL : host === "server" ? serverUrlValue.trim() : "";
  const busy = save.isPending || makeDefault.isPending || remove.isPending;
  // A failed load can't say what exists, so saving could overwrite a connection unwarned.
  const canEdit = canManage && !isError;
  const showForm = canEdit && editing !== null;
  const canSave = canManage && !busy && serverUrlToSave.length > 0 && accessToken.trim().length > 0;

  return (
    <CollapsibleIntegrationRow
      syncs={syncs}
      name={intl.formatMessage(messages.name)}
      description={
        isError
          ? intl.formatMessage(messages.loadError)
          : connections.length > 1 && defaultConnection
            ? intl.formatMessage(messages.connectionsDescription, {
                count: connections.length,
                name: defaultConnection.name,
              })
            : defaultConnection
              ? intl.formatMessage(messages.connectedDescription, {
                  serverUrl: defaultConnection.serverUrl,
                  username: defaultConnection.connectedUsername,
                })
              : intl.formatMessage(messages.description)
      }
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<SimpleBrandIcon icon={siGitlab} colored={defaultConnection !== null} />}
      isConnected={defaultConnection !== null}
      state={defaultConnection ? (state ?? "connected") : null}
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={(open) => {
        onExpandedChange(open);
        if (!open) setAsking(false);
      }}
      isLoading={isLoading}
    >
      <Box display="grid" spacing="1.5u">
        {isError ? null : connections.length === 0 ? (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...messages.intro} />
          </Text>
        ) : (
          <List spacing="1u">
            {connections.map((connection) => (
              <Box
                tagName="li"
                key={connection.id}
                display="grid"
                spacing="0.5u"
                borderRadius="standard"
                border="standard"
                background={done.labelAt(connection.id) ? "positive" : "canvas"}
                padding="1.5u"
                aria-label={connection.name}
              >
                <Row
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Text tagName="span" size="small" weight="medium">
                    {connection.name}
                  </Text>
                  {connection.isDefault ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...messages.defaultBadge} />
                    </Badge>
                  ) : null}
                  {done.markAt(connection.id)}
                </Row>
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...messages.connectedDescription}
                    values={{
                      serverUrl: connection.serverUrl,
                      username: connection.connectedUsername,
                    }}
                  />{" "}
                  {connection.syncCount > 0 ? (
                    <FormattedMessage
                      {...messages.usedBySyncs}
                      values={{ count: connection.syncCount }}
                    />
                  ) : null}
                </Text>
                {renderStatus(connection)}
                {canEdit ? (
                  <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
                    {connection.isDefault ? null : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => makeDefault.start(connection.id)}
                      >
                        <FormattedMessage {...messages.makeDefault} />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => startChange(connection)}
                    >
                      <FormattedMessage {...messages.change} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={intl.formatMessage(disconnectMessages.label, {
                        name: connection.name,
                      })}
                      onClick={() => {
                        setDisconnecting(connection);
                        setAsking(true);
                      }}
                    >
                      <FormattedMessage {...messages.disconnect} />
                    </Button>
                  </Row>
                ) : null}
              </Box>
            ))}
          </List>
        )}
        {canEdit && editing === null ? (
          <Box display="grid" spacing="1u">
            {connections.length > 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.addIntro} />
              </Text>
            ) : null}
            <Row spacing="0" alignX="end" width="auto">
              <Button
                type="button"
                variant={connections.length > 0 ? "outline" : "default"}
                size="sm"
                disabled={busy}
                onClick={() => setEditing({ mode: "add" })}
              >
                <PlusIcon />
                <FormattedMessage {...messages.addConnection} />
              </Button>
            </Row>
          </Box>
        ) : null}
        {showForm ? (
          <form
            className="grid gap-3 rounded-md border border-border p-3"
            aria-label={intl.formatMessage(changing ? messages.change : messages.addConnection)}
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave) {
                save.start({
                  connectionId: changing?.id ?? null,
                  input: { name: nameValue.trim(), serverUrl: serverUrlToSave, accessToken },
                });
              }
            }}
          >
            <Field>
              <FieldLabel htmlFor={nameFieldId}>
                <FormattedMessage {...messages.nameLabel} />
              </FieldLabel>
              <Input
                id={nameFieldId}
                autoComplete="off"
                maxLength={80}
                placeholder={namePlaceholder}
                value={nameValue}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.nameHint} />
              </Text>
            </Field>
            <Field>
              <FieldLabel htmlFor={hostFieldId}>
                <FormattedMessage {...messages.hostLabel} />
              </FieldLabel>
              <Select
                value={host ?? null}
                items={hostItems}
                disabled={busy}
                onValueChange={(value) => {
                  if (value === "gitlab.com" || value === "server") {
                    setHostChoice(value);
                  }
                }}
              >
                <SelectTrigger id={hostFieldId}>
                  <SelectValue placeholder={intl.formatMessage(messages.hostPlaceholder)} />
                </SelectTrigger>
                <SelectContent>
                  {hostItems.map((item) => (
                    <SelectItem key={item.value} value={item.value} label={item.label}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {host === "server" ? (
              <>
                <Field>
                  <FieldLabel htmlFor={serverUrlFieldId}>
                    <FormattedMessage {...messages.serverUrlLabel} />
                  </FieldLabel>
                  <Input
                    id={serverUrlFieldId}
                    type="url"
                    autoComplete="off"
                    placeholder="https://gitlab.example.com"
                    value={serverUrlValue}
                    disabled={busy}
                    onChange={(event) => setServerUrl(event.target.value)}
                  />
                </Field>
                {outgoingAddresses}
              </>
            ) : null}
            <Field>
              <FieldLabel htmlFor={tokenFieldId}>
                <FormattedMessage {...messages.tokenLabel} />
              </FieldLabel>
              <PasswordInput
                id={tokenFieldId}
                autoComplete="off"
                value={accessToken}
                disabled={busy}
                onChange={(event) => setAccessToken(event.target.value)}
                showLabel={intl.formatMessage(messages.showToken)}
                hideLabel={intl.formatMessage(messages.hideToken)}
              />
              {host ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...(changing && host === savedHost
                      ? messages.tokenReplaceHint
                      : host === "server"
                        ? messages.tokenHint
                        : messages.tokenHintGitLabCom)}
                  />
                </Text>
              ) : null}
            </Field>
            {changing ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.replaceWarning} />
                {changing.isDefault ? (
                  <>
                    {" "}
                    <FormattedMessage {...messages.replaceWarningDefault} />
                  </>
                ) : null}
              </Text>
            ) : null}
            <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
              <Button type="button" variant="ghost" disabled={busy} onClick={clearForm}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              <Button
                type="submit"
                pending={save.isPending}
                pendingLabel={<FormattedMessage {...messages.saving} />}
                disabled={!canSave}
              >
                <FloppyDiskIcon data-icon="inline-start" />
                <FormattedMessage {...messages.save} />
              </Button>
            </Row>
          </form>
        ) : null}
      </Box>
      <ConnectionDisconnectDialog
        name={asking ? (disconnecting?.name ?? null) : null}
        service="GitLab"
        description={
          disconnecting ? (
            <>
              <FormattedMessage
                {...messages.disconnectBody}
                values={{ count: disconnecting.syncCount }}
              />{" "}
              {!disconnecting.isDefault ? null : nextDefault ? (
                <FormattedMessage
                  {...messages.removeDefaultNext}
                  values={{ name: nextDefault.name }}
                />
              ) : (
                <FormattedMessage {...messages.removeLast} />
              )}{" "}
              {disconnecting.isDefault &&
              nextDefault &&
              nextDefault.serverUrl !== disconnecting.serverUrl ? (
                <FormattedMessage {...messages.removeDefaultOtherServer} />
              ) : null}
            </>
          ) : null
        }
        warning={<FormattedMessage {...messages.disconnectWarning} />}
        pending={remove.isPending}
        error={remove.error}
        onClose={() => {
          setAsking(false);
          remove.clearError();
        }}
        onConfirm={() => {
          if (disconnecting) remove.start(disconnecting.id);
        }}
      />
    </CollapsibleIntegrationRow>
  );
}
