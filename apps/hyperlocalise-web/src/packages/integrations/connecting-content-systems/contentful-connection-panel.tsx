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

import { useEffect, useId, useMemo, useState } from "react";
import { FloppyDiskIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { EditOnly, useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import type { AccountSyncs } from "@/packages/integrations/browsing-integrations/connection-state";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import type { ConnectedService } from "@/packages/integrations/browsing-integrations/service-connection";

import { contentfulConnectionPanelMessages as messages } from "./contentful-connection-panel.messages";

export type ContentfulConnection = {
  id: string;
  displayName: string;
  spaceId: string;
  environmentId: string;
  maskedTokenSuffix: string;
  /** `error` when Contentful refused the last test. */
  validationStatus: string;
  /** Why the last test failed. */
  validationMessage: string | null;
  webhook: {
    providerWebhookId: string | null;
    url: string | null;
    lastDeliveredAt: string | null;
    lastError: string | null;
  } | null;
};

export type ContentfulConnectionForm = {
  displayName: string;
  spaceId: string;
  environmentId: string;
  contentTypeIds: string[];
  accessToken: string;
};

export type ContentfulContentType = { id: string; name: string };

/** Connects a Contentful space, and chooses which of its content types are synced. */
export function ContentfulConnectionPanel({
  service,
  connection,
  isLoading,
  canManage,
  expanded,
  form,
  contentTypes,
  webhookSecret,
  onExpandedChange,
  onFormChange,
  onSave,
  onDisconnect,
  syncs,
}: {
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  service: ConnectedService;
  connection: ContentfulConnection | null;
  isLoading: boolean;
  /** False shows the connection without a way to change it. */
  canManage: boolean;
  expanded: boolean;
  form: ContentfulConnectionForm;
  /** The content types of the space in the form, loaded while people type. */
  contentTypes: {
    isLoading: boolean;
    error: Error | null;
    data?: readonly ContentfulContentType[];
  };
  /** The secret of a webhook that was made just now, or "". It can't be read again later. */
  webhookSecret: string;
  onExpandedChange: (expanded: boolean) => void;
  onFormChange: (form: ContentfulConnectionForm) => void;
  /** Rejects with the reason. */
  onSave: () => Promise<void>;
  /** Rejects with the reason. */
  onDisconnect: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const contentTypesFieldId = useId();
  const [isReplacingToken, setIsReplacingToken] = useState(false);
  const [isAskingToDisconnect, setIsAskingToDisconnect] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const save = useAction({
    onStart: failure.clear,
    run: () => onSave(),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved), "save"),
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.saveConnectionFailed), error),
  });
  const disconnect = useAction({
    onStart: () => {
      failure.clear();
      setDisconnectError(null);
    },
    run: () => onDisconnect(),
    onDone: () => {
      setIsAskingToDisconnect(false);
      onExpandedChange(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onFail: (_input: void, error) =>
      setDisconnectError(error instanceof Error ? error.message : ""),
  });
  const tokenRequired = !connection || isReplacingToken;
  const canDiscoverContentTypes =
    form.spaceId.trim().length > 0 && (form.accessToken.trim().length > 0 || connection !== null);
  const discoveredContentTypes = contentTypes.data ?? [];
  const canSaveContentfulConnection =
    form.displayName.trim().length > 0 &&
    form.spaceId.trim().length > 0 &&
    form.environmentId.trim().length > 0 &&
    // No content type means every type. They show only once Contentful accepts the token.
    (form.contentTypeIds.length > 0 || contentTypes.data !== undefined) &&
    (!tokenRequired || form.accessToken.trim().length > 0);

  useEffect(() => {
    setIsReplacingToken(false);
  }, [connection?.id]);

  useEffect(() => {
    if (!contentTypes.data || form.contentTypeIds.length === 0) {
      return;
    }

    const availableIds = new Set(contentTypes.data.map((contentType) => contentType.id));
    const nextIds = form.contentTypeIds.filter((id) => availableIds.has(id));
    if (nextIds.length !== form.contentTypeIds.length) {
      onFormChange({ ...form, contentTypeIds: nextIds });
    }
    // Prune stale selections only when Contentful metadata is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid loops on selection changes
  }, [contentTypes.data]);

  return (
    <CollapsibleIntegrationRow
      syncs={syncs}
      name={service.name}
      description={service.detail}
      failure={failure.notice}
      done={done.markAt()}
      icon={service.logo}
      isConnected={connection !== null}
      state={
        connection?.validationStatus === "error"
          ? "could-not-connect"
          : connection
            ? "connected"
            : null
      }
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      isLoading={isLoading}
    >
      <Rows spacing="4u">
        {connection?.validationStatus === "error" && connection.validationMessage ? (
          <Text size="small" tone="critical">
            {connection.validationMessage}
          </Text>
        ) : null}
        {connection ? (
          <Row spacing="1u" wrap="wrap" constrainChildren={false} textSize="xsmall">
            <Badge variant="outline">
              {intl.formatMessage(messages.tokenBadge, {
                suffix: connection.maskedTokenSuffix,
              })}
            </Badge>
            <Badge variant="outline">
              {intl.formatMessage(messages.spaceEnvironmentBadge, {
                spaceId: connection.spaceId,
                environmentId: connection.environmentId,
              })}
            </Badge>
          </Row>
        ) : null}

        <Rows spacing="2u">
          <Field density="compact">
            <FieldLabel>{intl.formatMessage(messages.displayNameLabel)}</FieldLabel>
            <Input
              value={form.displayName}
              placeholder={intl.formatMessage(messages.displayNamePlaceholder)}
              onChange={(event) => onFormChange({ ...form, displayName: event.target.value })}
            />
          </Field>
          <Grid columns={{ base: 1, large: 2 }} spacing="2u">
            <Field density="compact">
              <FieldLabel>{intl.formatMessage(messages.spaceIdLabel)}</FieldLabel>
              <Input
                value={form.spaceId}
                onChange={(event) => onFormChange({ ...form, spaceId: event.target.value })}
              />
            </Field>
            <Field density="compact">
              <FieldLabel>{intl.formatMessage(messages.environmentIdLabel)}</FieldLabel>
              <Input
                value={form.environmentId}
                placeholder={intl.formatMessage(messages.environmentIdPlaceholder)}
                onChange={(event) => onFormChange({ ...form, environmentId: event.target.value })}
              />
            </Field>
          </Grid>
          <EditOnly>
            {!connection || isReplacingToken ? (
              <Field density="compact">
                <FieldLabel>{intl.formatMessage(messages.cmaTokenLabel)}</FieldLabel>
                <ContentfulTokenGuidance />
                <Row spacing="1u" width="auto">
                  <Input
                    type="password"
                    value={form.accessToken}
                    autoComplete="off"
                    onChange={(event) => onFormChange({ ...form, accessToken: event.target.value })}
                  />
                  {connection ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsReplacingToken(false);
                        onFormChange({ ...form, accessToken: "" });
                      }}
                    >
                      {intl.formatMessage(messages.cancel)}
                    </Button>
                  ) : null}
                </Row>
              </Field>
            ) : (
              <Field density="compact">
                <FieldLabel>{intl.formatMessage(messages.cmaTokenLabel)}</FieldLabel>
                <ContentfulTokenGuidance />
                <Button
                  type="button"
                  variant="outline"
                  align="start"
                  onClick={() => setIsReplacingToken(true)}
                >
                  {intl.formatMessage(messages.replaceToken)}
                </Button>
              </Field>
            )}
          </EditOnly>
          <Field density="compact">
            <FieldLabel id={contentTypesFieldId}>
              {intl.formatMessage(messages.contentTypesLabel)}
            </FieldLabel>
            <ContentTypePicker
              contentTypes={discoveredContentTypes}
              isLoading={contentTypes.isLoading}
              loadError={contentTypes.error?.message ?? null}
              labelledBy={contentTypesFieldId}
              selectedIds={form.contentTypeIds}
              onChange={(contentTypeIds) => onFormChange({ ...form, contentTypeIds })}
              requiresCredentials={!canDiscoverContentTypes}
            />
            {discoveredContentTypes.length > 0 ? (
              <FieldDescription>{intl.formatMessage(messages.contentTypesHint)}</FieldDescription>
            ) : null}
          </Field>
        </Rows>

        {connection?.webhook ? (
          <Text tagName="div" size="small">
            <Title tagName="h4" typographyRole="group-title">
              <FormattedMessage {...messages.webhookHeading} />
            </Title>
            <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
              <FormattedMessage {...messages.webhookDescription} />
            </Box>
            <Box paddingTop="1.5u">
              <Box
                display="grid"
                spacing="1u"
                borderRadius="medium"
                background="faint"
                padding="1.5u"
                textSize="xsmall"
              >
                <Text tagName="span" size="inherit">
                  {intl.formatMessage(messages.registrationStatus, {
                    status: intl.formatMessage(
                      connection.webhook.providerWebhookId
                        ? messages.registrationRegistered
                        : connection.webhook.lastError
                          ? messages.registrationNotRegistered
                          : messages.registrationPending,
                    ),
                  })}
                </Text>
                <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                  {intl.formatMessage(messages.webhookUrl, {
                    url: connection.webhook.url ?? intl.formatMessage(messages.webhookUrlUnset),
                  })}
                </Text>
                {connection.webhook.providerWebhookId ? (
                  <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                    {intl.formatMessage(messages.contentfulWebhookId, {
                      webhookId: connection.webhook.providerWebhookId,
                    })}
                  </Text>
                ) : null}
                {webhookSecret ? (
                  <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                    {intl.formatMessage(messages.webhookSecret, {
                      secret: webhookSecret,
                    })}
                  </Text>
                ) : null}
                {webhookSecret ? (
                  <Text tagName="span" size="inherit" tone="content">
                    <FormattedMessage {...messages.webhookSecretHint} />
                  </Text>
                ) : null}
                {connection.webhook.lastError ? (
                  <Text tagName="span" tone="critical" size="inherit">
                    {connection.webhook.lastError}
                  </Text>
                ) : null}
                <Text tagName="span" size="inherit">
                  {connection.webhook.lastDeliveredAt
                    ? intl.formatMessage(messages.lastDeliveryAt, {
                        timestamp: connection.webhook.lastDeliveredAt,
                      })
                    : intl.formatMessage(messages.lastDeliveryNone)}
                </Text>
              </Box>
            </Box>
          </Text>
        ) : null}

        <EditOnly>
          <Row spacing="1u" alignX="end" constrainChildren={false}>
            {connection ? (
              <Button
                type="button"
                variant="outline"
                disabled={save.isPending}
                onClick={() => setIsAskingToDisconnect(true)}
              >
                <FormattedMessage {...messages.disconnect} />
              </Button>
            ) : null}
            <Button
              type="button"
              pending={save.isPending}
              done={done.labelAt("save")}
              pendingLabel={intl.formatMessage(messages.saving)}
              disabled={!canSaveContentfulConnection}
              onClick={() => save.start()}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              {intl.formatMessage(connection ? messages.updateConnection : messages.saveConnection)}
            </Button>
          </Row>
        </EditOnly>
      </Rows>
      <DeleteDialog
        open={isAskingToDisconnect}
        onOpenChange={(open) => {
          setIsAskingToDisconnect(open);
          if (!open) setDisconnectError(null);
        }}
        title={<FormattedMessage {...messages.disconnectTitle} />}
        description={
          <FormattedMessage
            {...messages.disconnectBody}
            values={{ name: connection?.displayName ?? form.displayName }}
          />
        }
        warning={<FormattedMessage {...messages.disconnectWarning} />}
        icon={LinkBreakIcon}
        confirmLabel={<FormattedMessage {...messages.disconnectConfirm} />}
        pending={disconnect.isPending}
        failure={
          disconnectError !== null ? (
            <FailureNotice
              title={intl.formatMessage(messages.disconnectFailed)}
              reason={disconnectError}
            />
          ) : null
        }
        onConfirm={() => disconnect.start()}
      />
    </CollapsibleIntegrationRow>
  );
}

function ContentfulTokenGuidance() {
  return (
    <FieldDescription>
      <FormattedMessage {...messages.tokenGuidance} />
    </FieldDescription>
  );
}

function ContentTypePicker({
  contentTypes,
  isLoading,
  loadError,
  labelledBy,
  selectedIds,
  onChange,
  requiresCredentials,
}: {
  contentTypes: readonly ContentfulContentType[];
  isLoading: boolean;
  loadError: string | null;
  labelledBy: string;
  selectedIds: string[];
  onChange: (contentTypeIds: string[]) => void;
  requiresCredentials: boolean;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleContentType(contentTypeId: string) {
    if (selected.has(contentTypeId)) {
      onChange(selectedIds.filter((id) => id !== contentTypeId));
      return;
    }
    onChange([...selectedIds, contentTypeId].toSorted());
  }

  if (requiresCredentials) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.enterCredentialsForContentTypes} />
      </Text>
    );
  }

  if (isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.loadingContentTypes} />
      </Text>
    );
  }

  if (loadError) {
    return (
      <Text size="small" tone="critical">
        {loadError}
      </Text>
    );
  }

  if (contentTypes.length === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noContentTypesFound} />
      </Text>
    );
  }

  if (viewOnly) {
    return (
      <ViewOnlyValue>
        {intl.formatList(
          contentTypes.filter(({ id }) => selected.has(id)).map(({ name }) => name),
          { type: "unit" },
        )}
      </ViewOnlyValue>
    );
  }

  return (
    <Row
      spacing="1u"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
      role="group"
      aria-labelledby={labelledBy}
    >
      {contentTypes.map((contentType) => {
        const isSelected = selected.has(contentType.id);
        return (
          <Button
            key={contentType.id}
            type="button"
            size="compact"
            variant={isSelected ? "default" : "outline"}
            onClick={() => toggleContentType(contentType.id)}
          >
            {contentType.name}
          </Button>
        );
      })}
    </Row>
  );
}
