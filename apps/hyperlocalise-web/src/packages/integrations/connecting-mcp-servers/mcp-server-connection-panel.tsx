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
import { LinkBreakIcon, FloppyDiskIcon, CodeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { connectionDisconnectDialogMessages as disconnectMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { useDisconnectQuestion } from "@/packages/integrations/listing-connections/use-disconnect-question";

import { mcpServerConnectionPanelMessages } from "./mcp-server-connection-panel.messages";

export type McpServerTransport = "http" | "sse";
export type McpServerAuthKind = "none" | "bearer" | "headers";

export type McpServerConnection = {
  id: string;
  displayName: string;
  serverUrl: string;
  transport: McpServerTransport;
  authKind: McpServerAuthKind;
  /** The end of the saved key. */
  maskedTokenSuffix: string;
};

export type NewMcpServer = {
  displayName: string;
  serverUrl: string;
  transport: McpServerTransport;
  authKind: McpServerAuthKind;
  bearerToken?: string;
  headers?: Record<string, string>;
};

type McpServerConnectionForm = {
  displayName: string;
  serverUrl: string;
  transport: McpServerTransport;
  authKind: McpServerAuthKind;
  bearerToken: string;
  headersJson: string;
};

const emptyForm = (): McpServerConnectionForm => ({
  displayName: "",
  serverUrl: "",
  transport: "http",
  authKind: "none",
  bearerToken: "",
  headersJson: "",
});

function parseHeadersJson(
  value: string,
): { ok: true; headers?: Record<string, string> } | { ok: false } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, headers: undefined };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false };
    }
    const headers: Record<string, string> = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (typeof entry !== "string") {
        return { ok: false };
      }
      headers[key] = entry;
    }
    return { ok: true, headers };
  } catch {
    return { ok: false };
  }
}

/** The servers whose tools automations may call. */
export function McpServerConnectionPanel({
  connections,
  isLoading,
  isError,
  canManage,
  renderTools,
  onAdd,
  onDisconnect,
}: {
  connections: readonly McpServerConnection[];
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  /**
   * A `McpServerAllowedTools` for a server. Open it for a new one, which is of no use until its
   * tools are chosen.
   */
  renderTools: (connection: McpServerConnection) => ReactNode;
  /** Resolves with its id, and rejects with the reason. */
  onAdd: (server: NewMcpServer) => Promise<string>;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: (connectionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const disabled = !canManage;
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<McpServerConnectionForm>(emptyForm);

  const save = useAction({
    onStart: failure.clear,
    run: async (server: McpServerConnectionForm) => {
      const headersResult = parseHeadersJson(server.headersJson);
      if (!headersResult.ok) {
        throw new Error(intl.formatMessage(mcpServerConnectionPanelMessages.invalidHeaders));
      }
      return onAdd({
        displayName: server.displayName.trim(),
        serverUrl: server.serverUrl.trim(),
        transport: server.transport,
        authKind: server.authKind,
        bearerToken: server.bearerToken.trim() || undefined,
        headers: headersResult.headers,
      });
    },
    onDone: (connectionId) => {
      setAdding(false);
      setForm(emptyForm());
      done.show(intl.formatMessage(doneMarkMessages.added), connectionId);
    },
    onFail: (_server, error) =>
      failure.show(intl.formatMessage(mcpServerConnectionPanelMessages.saveFailed), error),
  });
  const disconnect = useDisconnectQuestion({
    service: "MCP server",
    description: <FormattedMessage {...mcpServerConnectionPanelMessages.disconnectBody} />,
    warning: <FormattedMessage {...mcpServerConnectionPanelMessages.disconnectWarning} />,
    onStart: failure.clear,
    onDisconnect,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.disconnected)),
  });

  const isConnected = connections.length > 0;
  const showForm = adding || connections.length === 0;

  function handleExpandedChange(nextExpanded: boolean) {
    setExpanded(nextExpanded);
    if (!nextExpanded) {
      setAdding(false);
      setForm(emptyForm());
      return;
    }
    if (connections.length === 0) {
      setAdding(true);
    }
  }

  return (
    <CollapsibleIntegrationRow
      name={intl.formatMessage(mcpServerConnectionPanelMessages.rowName)}
      description={
        isError
          ? intl.formatMessage(mcpServerConnectionPanelMessages.fetchFailed)
          : intl.formatMessage(mcpServerConnectionPanelMessages.rowDescription)
      }
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<CodeIcon className="size-5" />}
      isConnected={isConnected}
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={handleExpandedChange}
      isLoading={isLoading}
    >
      <Rows spacing="3u">
        {connections.length > 0 ? (
          <List spacing="1u">
            {connections.map((connection) => (
              <Box
                tagName="li"
                key={connection.id}
                background={done.labelAt(connection.id) ? "positive" : undefined}
                display="flex"
                alignY="start"
                alignX="spaceBetween"
                spacing="1.5u"
                borderRadius="medium"
                border="standard"
                paddingX="1.5u"
                paddingY="1u"
              >
                <Box minWidth="0" width="full">
                  <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                    <Text lineClamp={1} size="small" weight="medium" tone="content">
                      {connection.displayName}
                    </Text>
                    <Badge variant="outline">{connection.transport.toUpperCase()}</Badge>
                    <Badge variant="outline">{connection.authKind}</Badge>
                    {done.markAt(connection.id)}
                  </Row>
                  <Text lineClamp={1} size="xsmall" tone="subtle">
                    {connection.serverUrl}
                  </Text>
                  {connection.authKind !== "none" ? (
                    <Text size="xsmall" tone="subtle">
                      {intl.formatMessage(mcpServerConnectionPanelMessages.tokenConfigured, {
                        suffix: connection.maskedTokenSuffix,
                      })}
                    </Text>
                  ) : null}
                  <Box paddingTop="1u">{renderTools(connection)}</Box>
                </Box>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled || disconnect.isPending}
                  aria-label={intl.formatMessage(disconnectMessages.label, {
                    name: connection.displayName,
                  })}
                  onClick={() => disconnect.ask(connection)}
                >
                  <LinkBreakIcon />
                </Button>
              </Box>
            ))}
          </List>
        ) : null}

        {isConnected && !adding ? (
          <Row spacing="0" alignX="end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => setAdding(true)}
            >
              <FormattedMessage {...mcpServerConnectionPanelMessages.addServer} />
            </Button>
          </Row>
        ) : null}

        {showForm ? (
          <Box display="grid" spacing="1.5u">
            <Field>
              <FieldLabel>
                <FormattedMessage {...mcpServerConnectionPanelMessages.displayNameLabel} />
              </FieldLabel>
              <Input
                value={form.displayName}
                disabled={disabled || save.isPending}
                onChange={(event) =>
                  setForm((current) => ({ ...current, displayName: event.target.value }))
                }
              />
            </Field>
            <Field>
              <FieldLabel>
                <FormattedMessage {...mcpServerConnectionPanelMessages.serverUrlLabel} />
              </FieldLabel>
              <Input
                value={form.serverUrl}
                disabled={disabled || save.isPending}
                placeholder="https://example.com/mcp"
                onChange={(event) =>
                  setForm((current) => ({ ...current, serverUrl: event.target.value }))
                }
              />
            </Field>
            <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
              <Field>
                <FieldLabel>
                  <FormattedMessage {...mcpServerConnectionPanelMessages.transportLabel} />
                </FieldLabel>
                <Select
                  value={form.transport}
                  disabled={disabled || save.isPending}
                  onValueChange={(value) => {
                    if (value !== "http" && value !== "sse") {
                      return;
                    }
                    setForm((current) => ({ ...current, transport: value }));
                  }}
                >
                  <SelectTrigger width="full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      value="http"
                      label={intl.formatMessage(mcpServerConnectionPanelMessages.transportHttp)}
                    >
                      <FormattedMessage {...mcpServerConnectionPanelMessages.transportHttp} />
                    </SelectItem>
                    <SelectItem
                      value="sse"
                      label={intl.formatMessage(mcpServerConnectionPanelMessages.transportSse)}
                    >
                      <FormattedMessage {...mcpServerConnectionPanelMessages.transportSse} />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>
                  <FormattedMessage {...mcpServerConnectionPanelMessages.authKindLabel} />
                </FieldLabel>
                <Select
                  value={form.authKind}
                  disabled={disabled || save.isPending}
                  onValueChange={(value) => {
                    if (value !== "none" && value !== "bearer" && value !== "headers") {
                      return;
                    }
                    setForm((current) => ({ ...current, authKind: value }));
                  }}
                >
                  <SelectTrigger width="full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      value="none"
                      label={intl.formatMessage(mcpServerConnectionPanelMessages.authNone)}
                    >
                      <FormattedMessage {...mcpServerConnectionPanelMessages.authNone} />
                    </SelectItem>
                    <SelectItem
                      value="bearer"
                      label={intl.formatMessage(mcpServerConnectionPanelMessages.authBearer)}
                    >
                      <FormattedMessage {...mcpServerConnectionPanelMessages.authBearer} />
                    </SelectItem>
                    <SelectItem
                      value="headers"
                      label={intl.formatMessage(mcpServerConnectionPanelMessages.authHeaders)}
                    >
                      <FormattedMessage {...mcpServerConnectionPanelMessages.authHeaders} />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </Grid>
            {form.authKind === "bearer" ? (
              <Field>
                <FieldLabel>
                  <FormattedMessage {...mcpServerConnectionPanelMessages.bearerTokenLabel} />
                </FieldLabel>
                <Input
                  type="password"
                  value={form.bearerToken}
                  disabled={disabled || save.isPending}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, bearerToken: event.target.value }))
                  }
                />
              </Field>
            ) : null}
            {form.authKind === "headers" ? (
              <Field>
                <FieldLabel>
                  <FormattedMessage {...mcpServerConnectionPanelMessages.headersLabel} />
                </FieldLabel>
                <Textarea
                  value={form.headersJson}
                  disabled={disabled || save.isPending}
                  placeholder={intl.formatMessage(
                    mcpServerConnectionPanelMessages.headersPlaceholder,
                  )}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, headersJson: event.target.value }))
                  }
                />
              </Field>
            ) : null}
            <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
              {isConnected ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={save.isPending}
                  onClick={() => {
                    setAdding(false);
                    setForm(emptyForm());
                  }}
                >
                  <FormattedMessage {...mcpServerConnectionPanelMessages.cancel} />
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                disabled={disabled || save.isPending}
                onClick={() => save.start(form)}
              >
                <FloppyDiskIcon />
                <FormattedMessage {...mcpServerConnectionPanelMessages.save} />
              </Button>
            </Row>
          </Box>
        ) : null}
      </Rows>
      {disconnect.dialog}
    </CollapsibleIntegrationRow>
  );
}
