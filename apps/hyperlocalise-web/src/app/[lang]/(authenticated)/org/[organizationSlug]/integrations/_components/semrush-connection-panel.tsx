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
import { useState } from "react";
import { LinkBreakIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { siSemrush } from "simple-icons";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createApiClient } from "@/lib/api-client";
import type { SemrushConnectionSummary } from "@/lib/semrush/types";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { ConnectionDisconnectDialog } from "./connection-disconnect-dialog";
import { connectionDisconnectDialogMessages as disconnectMessages } from "./connection-disconnect-dialog.messages";
import { CollapsibleIntegrationRow } from "./integration-row";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { semrushConnectionPanelMessages } from "./semrush-connection-panel.messages";

const api = createApiClient();

type SemrushConnectionForm = {
  displayName: string;
  apiKey: string;
};

const emptyForm = (): SemrushConnectionForm => ({
  displayName: "",
  apiKey: "",
});

export function useSemrushConnections(organizationSlug: string) {
  const intl = useIntl();

  return useQuery({
    queryKey: ["semrush-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["semrush-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(semrushConnectionPanelMessages.fetchFailed));
      }
      const body = await response.json();
      return body.semrushConnections as SemrushConnectionSummary[];
    },
  });
}

export function SemrushConnectionPanel({
  organizationSlug,
  disabled,
  isLast = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
  isLast?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const connectionsQuery = useSemrushConnections(organizationSlug);
  const [disconnecting, setDisconnecting] = useState<{ id: string; name: string } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<SemrushConnectionForm>(emptyForm);

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: SemrushConnectionForm) => {
      const apiKey = payload.apiKey.trim();
      if (!apiKey) {
        throw new Error(intl.formatMessage(semrushConnectionPanelMessages.apiKeyRequired));
      }

      const response = await api.api.orgs[":organizationSlug"]["semrush-connections"].$post({
        param: { organizationSlug },
        json: {
          displayName: payload.displayName.trim() || "Semrush",
          apiKey,
          enabled: true,
          validate: true,
        },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        throw new Error(
          body?.message || intl.formatMessage(semrushConnectionPanelMessages.saveFailed),
        );
      }
      return response.json();
    },
    onSuccess: async ({ semrushConnection }) => {
      setAdding(false);
      setForm(emptyForm());
      await queryClient.invalidateQueries({ queryKey: ["semrush-connections", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.added), semrushConnection.id);
    },
    onError: (error) => {
      failure.show(intl.formatMessage(semrushConnectionPanelMessages.saveFailed), error);
    },
  });

  const deleteMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      const response = await api.api.orgs[":organizationSlug"]["semrush-connections"][
        ":connectionId"
      ].$delete({
        param: { organizationSlug, connectionId },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        if (body?.error === "semrush_connection_in_use") {
          throw new Error(intl.formatMessage(semrushConnectionPanelMessages.deleteInUse));
        }
        throw new Error(body?.message ?? "");
      }
    },
    onSuccess: async () => {
      setDisconnecting(null);
      await queryClient.invalidateQueries({ queryKey: ["semrush-connections", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const connections = connectionsQuery.data ?? [];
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
      name={intl.formatMessage(semrushConnectionPanelMessages.rowName)}
      description={
        connectionsQuery.isError
          ? intl.formatMessage(semrushConnectionPanelMessages.fetchFailed)
          : intl.formatMessage(semrushConnectionPanelMessages.rowDescription)
      }
      loadFailed={connectionsQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<SimpleBrandIcon icon={siSemrush} colored={isConnected} />}
      isConnected={isConnected}
      userIsAdmin={!disabled}
      expanded={expanded}
      onExpandedChange={handleExpandedChange}
      isLoading={connectionsQuery.isLoading}
      isLast={isLast}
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
                flexWrap="wrap"
                alignY="center"
                alignX="spaceBetween"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                paddingX="1.5u"
                paddingY="1u"
              >
                <Box minWidth="0">
                  <Text tagName="div" lineClamp={1} size="small" tone="content">
                    {connection.displayName}
                  </Text>
                  <Text size="xsmall" tone="subtle">
                    {intl.formatMessage(semrushConnectionPanelMessages.tokenConfigured, {
                      suffix: connection.maskedApiKeySuffix,
                    })}
                  </Text>
                </Box>
                <Row spacing="1u" alignY="center" width="auto">
                  {done.markAt(connection.id)}
                  {connection.enabled ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...semrushConnectionPanelMessages.enabled} />
                    </Badge>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled || deleteMutation.isPending}
                    aria-label={intl.formatMessage(disconnectMessages.label, {
                      name: connection.displayName,
                    })}
                    onClick={() =>
                      setDisconnecting({ id: connection.id, name: connection.displayName })
                    }
                  >
                    <LinkBreakIcon />
                  </Button>
                </Row>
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
              <FormattedMessage {...semrushConnectionPanelMessages.addConnection} />
            </Button>
          </Row>
        ) : null}

        {showForm ? (
          <Box display="grid" spacing="1.5u">
            <Field>
              <FieldLabel>
                <FormattedMessage {...semrushConnectionPanelMessages.displayNameLabel} />
              </FieldLabel>
              <Input
                value={form.displayName}
                disabled={disabled || saveMutation.isPending}
                onChange={(event) =>
                  setForm((current) => ({ ...current, displayName: event.target.value }))
                }
              />
            </Field>
            <Field>
              <FieldLabel>
                <FormattedMessage {...semrushConnectionPanelMessages.apiKeyLabel} />
              </FieldLabel>
              <Input
                type="password"
                autoComplete="off"
                value={form.apiKey}
                disabled={disabled || saveMutation.isPending}
                onChange={(event) =>
                  setForm((current) => ({ ...current, apiKey: event.target.value }))
                }
              />
              <Text size="small" tone="subtle">
                <FormattedMessage {...semrushConnectionPanelMessages.apiKeyHelp} />
              </Text>
            </Field>
            <Row spacing="1u" alignX="end" width="auto">
              {isConnected ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saveMutation.isPending}
                  onClick={() => {
                    setAdding(false);
                    setForm(emptyForm());
                  }}
                >
                  <FormattedMessage {...semrushConnectionPanelMessages.cancel} />
                </Button>
              ) : null}
              <Button
                type="button"
                disabled={disabled || saveMutation.isPending}
                onClick={() => saveMutation.mutate(form)}
              >
                <FloppyDiskIcon />
                <FormattedMessage {...semrushConnectionPanelMessages.save} />
              </Button>
            </Row>
          </Box>
        ) : null}
      </Rows>
      <ConnectionDisconnectDialog
        name={disconnecting?.name ?? null}
        service="Semrush"
        description={<FormattedMessage {...semrushConnectionPanelMessages.disconnectBody} />}
        warning={<FormattedMessage {...semrushConnectionPanelMessages.disconnectWarning} />}
        pending={deleteMutation.isPending}
        error={deleteMutation.error}
        onClose={() => {
          setDisconnecting(null);
          deleteMutation.reset();
        }}
        onConfirm={() => {
          if (disconnecting) deleteMutation.mutate(disconnecting.id);
        }}
      />
    </CollapsibleIntegrationRow>
  );
}
