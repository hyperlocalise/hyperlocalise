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
import { useId, useState, type FormEvent } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { siZendesk } from "simple-icons";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import type { ZendeskConnectionSummary } from "@/lib/zendesk/types";

import { ConnectionDisconnectDialog } from "./connection-disconnect-dialog";
import { CollapsibleIntegrationRow } from "./integration-row";
import { zendeskConnectionPanelMessages as messages } from "./zendesk-connection-panel.messages";

const ERROR_MESSAGES: Record<string, MessageDescriptor> = {
  invalid_zendesk_connection_payload: messages.invalidPayload,
  zendesk_invalid_credentials: messages.invalidCredentials,
  zendesk_account_not_found: messages.accountNotFound,
  zendesk_access_denied: messages.accessDenied,
  zendesk_help_center_already_connected: messages.alreadyConnected,
};

type ConnectionForm = {
  displayName: string;
  subdomain: string;
  helpCenterSubdomain: string;
  clientId: string;
  clientSecret: string;
};

const EMPTY_FORM: ConnectionForm = {
  displayName: "",
  subdomain: "",
  helpCenterSubdomain: "",
  clientId: "",
  clientSecret: "",
};

const FIELDS: Array<{
  name: keyof ConnectionForm;
  label: MessageDescriptor;
  help?: MessageDescriptor;
  /** An existing connection keeps its help center, since imported files point at it. */
  fixed?: boolean;
  optional?: boolean;
}> = [
  { name: "displayName", label: messages.displayNameLabel, optional: true },
  { name: "subdomain", label: messages.subdomainLabel, help: messages.subdomainHelp, fixed: true },
  {
    name: "helpCenterSubdomain",
    label: messages.brandLabel,
    help: messages.brandHelp,
    fixed: true,
    optional: true,
  },
  { name: "clientId", label: messages.clientIdLabel },
  { name: "clientSecret", label: messages.clientSecretLabel },
];

const connectionsApi = apiClient.api.orgs[":organizationSlug"]["zendesk-connections"];

export function ZendeskConnectionPanel({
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
  const [disconnecting, setDisconnecting] = useState<{ id: string; name: string } | null>(null);
  const [expanded, setExpanded] = useState(false);
  /** The connection in the form, or "new". */
  const [editing, setEditing] = useState<ZendeskConnectionSummary | "new" | null>(null);

  const summary = resolveWorkspaceIntegrationSummary(intl, "zendesk");
  const queryKey = ["zendesk-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchFailed));
      }
      return (await response.json()).zendeskConnections;
    },
  });
  const connections = connectionsQuery.data ?? [];

  const deleteMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      const response = await connectionsApi[":connectionId"].$delete({
        param: { organizationSlug, connectionId },
      });
      if (!response.ok) {
        throw new Error("");
      }
    },
    onSuccess: async () => {
      setDisconnecting(null);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey });
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const formTarget =
    editing ?? (connectionsQuery.isSuccess && connections.length === 0 && !disabled ? "new" : null);

  return (
    <CollapsibleIntegrationRow
      name={summary?.name ?? ""}
      description={summary?.detail ?? ""}
      failure={failure.notice}
      done={done.markAt()}
      icon={<SimpleBrandIcon icon={siZendesk} colored={connections.length > 0} />}
      isConnected={connections.length > 0}
      userIsAdmin={!disabled}
      expanded={expanded}
      onExpandedChange={(next) => {
        setExpanded(next);
        setEditing(null);
      }}
      isLoading={connectionsQuery.isPending}
      isLast={isLast}
    >
      <Rows spacing="2u">
        {connectionsQuery.isError ? (
          <LoadError
            title={<FormattedMessage {...messages.fetchFailed} />}
            onRetry={() => void connectionsQuery.refetch()}
          />
        ) : null}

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
                    <FormattedMessage
                      {...messages.secretSuffix}
                      values={{
                        address: `${connection.helpCenterSubdomain}.zendesk.com`,
                        suffix: connection.maskedSecretSuffix,
                      }}
                    />
                  </Text>
                </Box>
                <Row spacing="1u" alignY="center" width="auto">
                  {done.markAt(connection.id)}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    aria-label={intl.formatMessage(messages.editLabel, {
                      name: connection.displayName,
                    })}
                    onClick={() => setEditing(connection)}
                  >
                    <FormattedMessage {...messages.edit} />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled || deleteMutation.isPending}
                    aria-label={intl.formatMessage(messages.disconnectLabel, {
                      name: connection.displayName,
                    })}
                    onClick={() =>
                      setDisconnecting({ id: connection.id, name: connection.displayName })
                    }
                  >
                    <FormattedMessage {...messages.disconnect} />
                  </Button>
                </Row>
              </Box>
            ))}
          </List>
        ) : null}

        {formTarget ? (
          <ZendeskConnectionForm
            key={formTarget === "new" ? "new" : formTarget.id}
            organizationSlug={organizationSlug}
            connection={formTarget === "new" ? null : formTarget}
            onSaved={async (connectionId) => {
              setEditing(null);
              await queryClient.invalidateQueries({ queryKey });
              done.show(
                intl.formatMessage(
                  formTarget === "new" ? doneMarkMessages.added : doneMarkMessages.saved,
                ),
                connectionId,
              );
            }}
            onCancel={connections.length > 0 ? () => setEditing(null) : undefined}
          />
        ) : connections.length > 0 && !disabled ? (
          <Row spacing="0" alignX="end">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing("new")}>
              <FormattedMessage {...messages.addConnection} />
            </Button>
          </Row>
        ) : null}
      </Rows>
      <ConnectionDisconnectDialog
        name={disconnecting?.name ?? null}
        service="Zendesk"
        description={<FormattedMessage {...messages.disconnectBody} />}
        warning={<FormattedMessage {...messages.disconnectWarning} />}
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

function ZendeskConnectionForm({
  organizationSlug,
  connection,
  onSaved,
  onCancel,
}: {
  organizationSlug: string;
  connection: ZendeskConnectionSummary | null;
  onSaved: (connectionId: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const formId = useId();
  const [form, setForm] = useState<ConnectionForm>(
    connection
      ? {
          displayName: connection.displayName,
          subdomain: connection.subdomain,
          helpCenterSubdomain:
            connection.helpCenterSubdomain === connection.subdomain
              ? ""
              : connection.helpCenterSubdomain,
          clientId: connection.clientId,
          clientSecret: "",
        }
      : EMPTY_FORM,
  );
  const secretRequired = !connection || form.clientId.trim() !== connection.clientId;

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const displayName = form.displayName.trim() || "Zendesk";
      const credentials = {
        clientId: form.clientId.trim(),
        clientSecret: form.clientSecret.trim(),
      };
      const response = connection
        ? await connectionsApi[":connectionId"].$patch({
            param: { organizationSlug, connectionId: connection.id },
            json: { displayName, ...(credentials.clientSecret ? { credentials } : {}) },
          })
        : await connectionsApi.$post({
            param: { organizationSlug },
            json: {
              ...credentials,
              displayName,
              subdomain: form.subdomain,
              helpCenterSubdomain: form.helpCenterSubdomain.trim() || undefined,
            },
          });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(
          intl.formatMessage(ERROR_MESSAGES[body?.error ?? ""] ?? messages.saveFailed),
        );
      }
      return (await response.json()).zendeskConnection.id;
    },
    onSuccess: async (connectionId) => {
      await onSaved(connectionId);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const complete =
    form.subdomain.trim() !== "" &&
    form.clientId.trim() !== "" &&
    (!secretRequired || form.clientSecret.trim() !== "");

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (complete && !saveMutation.isPending) {
          saveMutation.mutate();
        }
      }}
    >
      <Rows spacing="1.5u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.clientHelp} />
        </Text>
        {FIELDS.map((field) => {
          const id = `${formId}-${field.name}`;
          const isSecret = field.name === "clientSecret";
          const help = isSecret && !secretRequired ? messages.secretKeepHelp : field.help;
          return (
            <Field key={field.name}>
              <FieldLabel htmlFor={id}>
                <FormattedMessage {...field.label} />
              </FieldLabel>
              <Input
                id={id}
                type={isSecret ? "password" : "text"}
                autoComplete="off"
                required={isSecret ? secretRequired : !field.optional}
                value={form[field.name]}
                disabled={saveMutation.isPending || Boolean(field.fixed && connection)}
                onChange={(event) => {
                  const { value } = event.currentTarget;
                  setForm((current) => ({ ...current, [field.name]: value }));
                }}
              />
              {help ? (
                <FieldDescription>
                  <FormattedMessage {...help} />
                </FieldDescription>
              ) : null}
            </Field>
          );
        })}
        <Row spacing="1u" alignX="end">
          {onCancel ? (
            <Button
              type="button"
              variant="ghost"
              disabled={saveMutation.isPending}
              onClick={onCancel}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
          ) : null}
          <Button type="submit" pending={saveMutation.isPending} disabled={!complete}>
            <FloppyDiskIcon />
            <FormattedMessage {...messages.save} />
          </Button>
        </Row>
        {failure.notice}
      </Rows>
    </form>
  );
}
