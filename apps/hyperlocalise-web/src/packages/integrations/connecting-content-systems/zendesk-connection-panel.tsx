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

import { useId, useState, type FormEvent } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import type { ConnectedService } from "@/packages/integrations/browsing-integrations/service-connection";
import { ConnectionList } from "@/packages/integrations/listing-connections/connection-list";
import { useDisconnectQuestion } from "@/packages/integrations/listing-connections/use-disconnect-question";

import { zendeskConnectionPanelMessages as messages } from "./zendesk-connection-panel.messages";

export type ZendeskConnection = {
  id: string;
  displayName: string;
  subdomain: string;
  /** A brand has its own help center, on its own subdomain. */
  helpCenterSubdomain: string;
  clientId: string;
  maskedSecretSuffix: string;
};

export type ZendeskConnectionForm = Pick<
  ZendeskConnection,
  "displayName" | "subdomain" | "helpCenterSubdomain" | "clientId"
> & { clientSecret: string };

const EMPTY_FORM: ZendeskConnectionForm = {
  displayName: "",
  subdomain: "",
  helpCenterSubdomain: "",
  clientId: "",
  clientSecret: "",
};

const FIELDS: Array<{
  name: keyof ZendeskConnectionForm;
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

/** Connects the help centers of Zendesk, one for each brand. */
export function ZendeskConnectionPanel({
  service,
  connections,
  isLoading,
  isError,
  canManage,
  onRetry,
  onSave,
  onDisconnect,
  syncs,
}: {
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  service: ConnectedService;
  connections: readonly ZendeskConnection[];
  isLoading: boolean;
  isError: boolean;
  /** False shows the connections without a way to change them. */
  canManage: boolean;
  /** Loads the connections again. */
  onRetry: () => void;
  /**
   * Adds a connection, or changes the given one. An empty `clientSecret` keeps the saved one.
   * Resolves with the id of the connection, or rejects with the reason.
   */
  onSave: (form: ZendeskConnectionForm, connectionId: string | null) => Promise<string>;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: (connectionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [expanded, setExpanded] = useState(false);
  /** The connection in the form, or "new". */
  const [editing, setEditing] = useState<ZendeskConnection | "new" | null>(null);
  const isConnected = connections.length > 0;
  const disconnectQuestion = useDisconnectQuestion({
    service: service.name,
    description: <FormattedMessage {...messages.disconnectBody} />,
    warning: <FormattedMessage {...messages.disconnectWarning} />,
    onStart: failure.clear,
    onDisconnect,
    onDone: () => {
      setEditing(null);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });
  const formTarget =
    editing ?? (!isLoading && !isError && !isConnected && canManage ? "new" : null);

  return (
    <CollapsibleIntegrationRow
      syncs={syncs}
      name={service.name}
      description={service.detail}
      failure={failure.notice}
      done={done.markAt()}
      icon={service.logo}
      isConnected={isConnected}
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={(next) => {
        setExpanded(next);
        setEditing(null);
      }}
      isLoading={isLoading}
    >
      <Rows spacing="2u">
        {isError ? (
          <LoadError title={<FormattedMessage {...messages.fetchFailed} />} onRetry={onRetry} />
        ) : null}

        {isConnected ? (
          <ConnectionList
            connections={connections}
            done={done}
            renderDetails={(connection) => (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.secretSuffix}
                  values={{
                    address: `${connection.helpCenterSubdomain}.zendesk.com`,
                    suffix: connection.maskedSecretSuffix,
                  }}
                />
              </Text>
            )}
            renderActions={(connection) => (
              <EditOnly>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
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
                  disabled={disconnectQuestion.isPending}
                  aria-label={intl.formatMessage(messages.disconnectLabel, {
                    name: connection.displayName,
                  })}
                  onClick={() => disconnectQuestion.ask(connection)}
                >
                  <FormattedMessage {...messages.disconnect} />
                </Button>
              </EditOnly>
            )}
          />
        ) : null}

        {formTarget ? (
          <ConnectionForm
            key={formTarget === "new" ? "new" : formTarget.id}
            connection={formTarget === "new" ? null : formTarget}
            onSave={onSave}
            onSaved={(connectionId) => {
              setEditing(null);
              done.show(
                intl.formatMessage(
                  formTarget === "new" ? doneMarkMessages.added : doneMarkMessages.saved,
                ),
                connectionId,
              );
            }}
            onCancel={isConnected ? () => setEditing(null) : undefined}
          />
        ) : isConnected && canManage ? (
          <Row spacing="0" alignX="end">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing("new")}>
              <FormattedMessage {...messages.addConnection} />
            </Button>
          </Row>
        ) : null}
      </Rows>
      {disconnectQuestion.dialog}
    </CollapsibleIntegrationRow>
  );
}

function ConnectionForm({
  connection,
  onSave,
  onSaved,
  onCancel,
}: {
  connection: ZendeskConnection | null;
  onSave: (form: ZendeskConnectionForm, connectionId: string | null) => Promise<string>;
  onSaved: (connectionId: string) => void;
  onCancel?: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const formId = useId();
  const [form, setForm] = useState<ZendeskConnectionForm>(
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

  const save = useAction({
    onStart: failure.clear,
    run: () =>
      onSave(
        {
          displayName: form.displayName.trim(),
          subdomain: form.subdomain,
          helpCenterSubdomain: form.helpCenterSubdomain.trim(),
          clientId: form.clientId.trim(),
          clientSecret: form.clientSecret.trim(),
        },
        connection?.id ?? null,
      ),
    onDone: (connectionId, _input: void) => onSaved(connectionId),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const complete =
    form.subdomain.trim() !== "" &&
    form.clientId.trim() !== "" &&
    (!secretRequired || form.clientSecret.trim() !== "");

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (complete && !save.isPending) {
          save.start();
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
              <FieldLabel htmlFor={id} optional={field.optional}>
                <FormattedMessage {...field.label} />
              </FieldLabel>
              <Input
                id={id}
                type={isSecret ? "password" : "text"}
                autoComplete="off"
                required={isSecret ? secretRequired : !field.optional}
                value={form[field.name]}
                disabled={save.isPending || Boolean(field.fixed && connection)}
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
            <Button type="button" variant="ghost" disabled={save.isPending} onClick={onCancel}>
              <FormattedMessage {...messages.cancel} />
            </Button>
          ) : null}
          <Button type="submit" pending={save.isPending} disabled={!complete}>
            <FloppyDiskIcon />
            <FormattedMessage {...messages.save} />
          </Button>
        </Row>
        {failure.notice}
      </Rows>
    </form>
  );
}
