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
import { useEffect, useId, useMemo, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { FailureNoticeState } from "@/components/ui/failure-notice";

import { contentfulConnectionPanelMessages } from "./contentful-connection-panel.messages";
import { createApiClient } from "@/lib/api-client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

const api = createApiClient();

export type ContentfulConnectionSummary = {
  id: string;
  displayName: string;
  /** @deprecated Project configuration lives on automations. */
  projectId: string | null;
  spaceId: string;
  environmentId: string;
  /** @deprecated Locale configuration lives on automations. */
  sourceLocale: string | null;
  /** @deprecated Locale configuration lives on automations. */
  targetLocales: string[];
  contentTypeIds: string[];
  validationStatus: string;
  validationMessage: string | null;
  maskedTokenSuffix: string;
  webhook: {
    id: string;
    status: string;
    providerWebhookId: string | null;
    url: string | null;
    lastDeliveryId: string | null;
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

type ContentfulContentTypeOption = {
  id: string;
  name: string;
};

type SaveContentfulConnectionPayloadBase = {
  displayName: string;
  spaceId: string;
  environmentId: string;
  contentTypeIds: string[];
};

type SaveContentfulConnectionPayload =
  | (SaveContentfulConnectionPayloadBase & {
      connectionId: string;
      accessToken?: string;
    })
  | (SaveContentfulConnectionPayloadBase & {
      connectionId?: undefined;
      accessToken: string;
    });

export function useContentfulConnections(organizationSlug: string) {
  const intl = useIntl();

  return useQuery({
    queryKey: ["contentful-connections", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["contentful-connections"].$get({
        param: { organizationSlug },
      });
      if (!res.ok) {
        throw new Error(
          intl.formatMessage(contentfulConnectionPanelMessages.fetchConnectionsFailed),
        );
      }
      const data = await res.json();
      return data.contentfulConnections as ContentfulConnectionSummary[];
    },
  });
}

function useDiscoverContentfulSpace(input: {
  organizationSlug: string;
  spaceId: string;
  environmentId: string;
  accessToken: string;
  connectionId?: string;
  enabled: boolean;
}) {
  const intl = useIntl();
  const trimmedSpaceId = input.spaceId.trim();
  const trimmedEnvironmentId = input.environmentId.trim() || "master";
  const trimmedAccessToken = input.accessToken.trim();
  const canDiscover =
    input.enabled &&
    trimmedSpaceId.length > 0 &&
    trimmedEnvironmentId.length > 0 &&
    (trimmedAccessToken.length > 0 || Boolean(input.connectionId));

  return useQuery({
    queryKey: [
      "contentful-space-discovery",
      input.organizationSlug,
      trimmedSpaceId,
      trimmedEnvironmentId,
      input.connectionId ?? null,
      trimmedAccessToken || "stored",
    ],
    enabled: canDiscover,
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["contentful-connections"].discover.$post({
        param: { organizationSlug: input.organizationSlug },
        json: {
          spaceId: trimmedSpaceId,
          environmentId: trimmedEnvironmentId,
          ...(trimmedAccessToken ? { accessToken: trimmedAccessToken } : {}),
          ...(input.connectionId ? { connectionId: input.connectionId } : {}),
        },
      });
      if (!res.ok) {
        const fallbackMessage = intl.formatMessage(
          contentfulConnectionPanelMessages.loadMetadataFailed,
        );
        const error = await res.json().catch(() => ({ message: fallbackMessage }));
        const message =
          typeof error === "object" &&
          error !== null &&
          "message" in error &&
          typeof error.message === "string" &&
          error.message.length > 0
            ? error.message
            : typeof error === "object" &&
                error !== null &&
                "error" in error &&
                typeof error.error === "string"
              ? error.error.replaceAll("_", " ")
              : fallbackMessage;
        throw new Error(message);
      }
      const data = await res.json();
      return data.contentfulSpaceDiscovery as {
        environmentId: string;
        locales: Array<{ code: string; name: string; default: boolean }>;
        contentTypes: ContentfulContentTypeOption[];
      };
    },
  });
}

export function useSaveContentfulConnection(organizationSlug: string, failure: FailureNoticeState) {
  const intl = useIntl();
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: SaveContentfulConnectionPayload) => {
      const fieldConfig = { fieldMode: "auto" as const, overwriteDraftLocales: false };
      const accessToken = payload.accessToken?.trim();

      const res = await (payload.connectionId
        ? api.api.orgs[":organizationSlug"]["contentful-connections"][":connectionId"].$patch({
            param: { organizationSlug, connectionId: payload.connectionId },
            json: {
              displayName: payload.displayName,
              spaceId: payload.spaceId,
              environmentId: payload.environmentId,
              contentTypeIds: payload.contentTypeIds,
              fieldConfig,
              enabled: true,
              ...(accessToken ? { accessToken } : {}),
            },
          })
        : (() => {
            if (!accessToken) {
              throw new Error("accessToken is required for new Contentful connections");
            }
            return api.api.orgs[":organizationSlug"]["contentful-connections"].$post({
              param: { organizationSlug },
              json: {
                displayName: payload.displayName,
                spaceId: payload.spaceId,
                environmentId: payload.environmentId,
                contentTypeIds: payload.contentTypeIds,
                fieldConfig,
                enabled: true,
                accessToken,
              },
            });
          })());
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "contentful_connection_failed" }));
        throw new Error(
          "message" in error
            ? String(error.message)
            : intl.formatMessage(contentfulConnectionPanelMessages.saveConnectionFailed),
        );
      }
      return res.json();
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: ["contentful-connections", organizationSlug],
      });
      toast.success(intl.formatMessage(contentfulConnectionPanelMessages.connectionSavedToast));
      if (result.webhookSecret) {
        toast.message(
          intl.formatMessage(contentfulConnectionPanelMessages.webhookRegisteredToastTitle),
          {
            description: intl.formatMessage(
              contentfulConnectionPanelMessages.webhookRegisteredToastDescription,
            ),
          },
        );
      } else if (result.contentfulConnection.webhook?.providerWebhookId) {
        toast.message(
          intl.formatMessage(contentfulConnectionPanelMessages.webhookSyncedToastTitle),
          {
            description: intl.formatMessage(
              contentfulConnectionPanelMessages.webhookSyncedToastDescription,
            ),
          },
        );
      } else if (result.contentfulConnection.webhook?.lastError) {
        toast.message(
          intl.formatMessage(contentfulConnectionPanelMessages.webhookNeedsAttentionToastTitle),
          {
            description: result.contentfulConnection.webhook.lastError,
          },
        );
      }
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(contentfulConnectionPanelMessages.saveConnectionFailed),
        error,
      );
    },
  });
}

function useDisconnectContentful(
  organizationSlug: string,
  onDisconnected: () => void,
  failure: FailureNoticeState,
) {
  const intl = useIntl();
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      const res = await api.api.orgs[":organizationSlug"]["contentful-connections"][
        ":connectionId"
      ].$delete({ param: { organizationSlug, connectionId } });
      if (!res.ok) {
        throw new Error(intl.formatMessage(contentfulConnectionPanelMessages.disconnectFailed));
      }
    },
    // Not on `mutate`: the button is gone once the list has no connection.
    onSuccess: async () => {
      onDisconnected();
      toast.success(intl.formatMessage(contentfulConnectionPanelMessages.disconnectedToast));
      await queryClient.invalidateQueries({
        queryKey: ["contentful-connections", organizationSlug],
      });
    },
    onError: (error) => {
      failure.show(intl.formatMessage(contentfulConnectionPanelMessages.disconnectFailed), error);
    },
  });
}

function DisconnectContentful({
  connection,
  disabled,
  onDisconnected,
  organizationSlug,
  failure,
}: {
  connection: ContentfulConnectionSummary;
  failure: FailureNoticeState;
  disabled: boolean;
  onDisconnected: () => void;
  organizationSlug: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const disconnect = useDisconnectContentful(organizationSlug, onDisconnected, failure);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        pending={disconnect.isPending}
        pendingLabel={<FormattedMessage {...contentfulConnectionPanelMessages.disconnecting} />}
        onClick={() => setConfirming(true)}
      >
        <FormattedMessage {...contentfulConnectionPanelMessages.disconnect} />
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...contentfulConnectionPanelMessages.disconnectTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...contentfulConnectionPanelMessages.disconnectBody}
                values={{ name: connection.displayName }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...contentfulConnectionPanelMessages.cancel} />
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                disconnect.mutate(connection.id);
              }}
            >
              <FormattedMessage {...contentfulConnectionPanelMessages.disconnect} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ContentfulTokenGuidance() {
  return (
    <FieldDescription>
      <FormattedMessage {...contentfulConnectionPanelMessages.tokenGuidance} />
    </FieldDescription>
  );
}

function ContentTypePicker({
  contentTypes,
  disabled,
  isLoading,
  loadError,
  labelledBy,
  selectedIds,
  onChange,
  requiresCredentials,
}: {
  contentTypes: ContentfulContentTypeOption[];
  disabled: boolean;
  isLoading: boolean;
  loadError: string | null;
  labelledBy: string;
  selectedIds: string[];
  onChange: (contentTypeIds: string[]) => void;
  requiresCredentials: boolean;
}) {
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
        <FormattedMessage {...contentfulConnectionPanelMessages.enterCredentialsForContentTypes} />
      </Text>
    );
  }

  if (isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...contentfulConnectionPanelMessages.loadingContentTypes} />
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
        <FormattedMessage {...contentfulConnectionPanelMessages.noContentTypesFound} />
      </Text>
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
            disabled={disabled}
            onClick={() => toggleContentType(contentType.id)}
          >
            {contentType.name}
          </Button>
        );
      })}
    </Row>
  );
}

export function ContentfulConnectionPanel({
  connection,
  disabled,
  lastWebhookSecret,
  onDisconnected,
  onSave,
  isSaving,
  form,
  onFormChange,
  organizationSlug,
  failure,
}: {
  connection?: ContentfulConnectionSummary;
  failure: FailureNoticeState;
  disabled: boolean;
  lastWebhookSecret: string;
  onDisconnected: () => void;
  onSave: () => void;
  isSaving: boolean;
  form: ContentfulConnectionForm;
  onFormChange: (form: ContentfulConnectionForm) => void;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const contentTypesFieldId = useId();
  const [isReplacingToken, setIsReplacingToken] = useState(false);
  const tokenRequired = !connection || isReplacingToken;
  const canDiscoverContentTypes =
    form.spaceId.trim().length > 0 &&
    (form.accessToken.trim().length > 0 || Boolean(connection?.id));
  const discoveryQuery = useDiscoverContentfulSpace({
    organizationSlug,
    spaceId: form.spaceId,
    environmentId: form.environmentId,
    accessToken: form.accessToken,
    connectionId: connection?.id,
    enabled: canDiscoverContentTypes,
  });
  const discoveredContentTypes = discoveryQuery.data?.contentTypes ?? [];
  const canSaveContentfulConnection =
    form.displayName.trim().length > 0 &&
    form.spaceId.trim().length > 0 &&
    form.environmentId.trim().length > 0 &&
    // No content type means every type. They show only once Contentful accepts the token.
    (form.contentTypeIds.length > 0 || discoveryQuery.isSuccess) &&
    (!tokenRequired || form.accessToken.trim().length > 0);

  useEffect(() => {
    setIsReplacingToken(false);
  }, [connection?.id]);

  useEffect(() => {
    if (!discoveryQuery.data || form.contentTypeIds.length === 0) {
      return;
    }

    const availableIds = new Set(
      discoveryQuery.data.contentTypes.map((contentType) => contentType.id),
    );
    const nextIds = form.contentTypeIds.filter((id) => availableIds.has(id));
    if (nextIds.length !== form.contentTypeIds.length) {
      onFormChange({ ...form, contentTypeIds: nextIds });
    }
    // Prune stale selections only when Contentful metadata is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid loops on selection changes
  }, [discoveryQuery.data]);

  return (
    <Rows spacing="4u">
      {connection ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false} textSize="xsmall">
          <Badge variant="outline">
            {intl.formatMessage(contentfulConnectionPanelMessages.tokenBadge, {
              suffix: connection.maskedTokenSuffix,
            })}
          </Badge>
          <Badge variant="outline">
            {intl.formatMessage(contentfulConnectionPanelMessages.spaceEnvironmentBadge, {
              spaceId: connection.spaceId,
              environmentId: connection.environmentId,
            })}
          </Badge>
        </Row>
      ) : null}

      <Rows spacing="2u">
        <Field density="compact">
          <FieldLabel>
            {intl.formatMessage(contentfulConnectionPanelMessages.displayNameLabel)}
          </FieldLabel>
          <Input
            value={form.displayName}
            disabled={disabled}
            placeholder={intl.formatMessage(
              contentfulConnectionPanelMessages.displayNamePlaceholder,
            )}
            onChange={(event) => onFormChange({ ...form, displayName: event.target.value })}
          />
        </Field>
        <Grid columns={{ base: 1, large: 2 }} spacing="2u">
          <Field density="compact">
            <FieldLabel>
              {intl.formatMessage(contentfulConnectionPanelMessages.spaceIdLabel)}
            </FieldLabel>
            <Input
              value={form.spaceId}
              disabled={disabled}
              onChange={(event) => onFormChange({ ...form, spaceId: event.target.value })}
            />
          </Field>
          <Field density="compact">
            <FieldLabel>
              {intl.formatMessage(contentfulConnectionPanelMessages.environmentIdLabel)}
            </FieldLabel>
            <Input
              value={form.environmentId}
              disabled={disabled}
              placeholder={intl.formatMessage(
                contentfulConnectionPanelMessages.environmentIdPlaceholder,
              )}
              onChange={(event) => onFormChange({ ...form, environmentId: event.target.value })}
            />
          </Field>
        </Grid>
        {!connection || isReplacingToken ? (
          <Field density="compact">
            <FieldLabel>
              {intl.formatMessage(contentfulConnectionPanelMessages.cmaTokenLabel)}
            </FieldLabel>
            <ContentfulTokenGuidance />
            <Row spacing="1u" width="auto">
              <Input
                type="password"
                value={form.accessToken}
                disabled={disabled}
                autoComplete="off"
                onChange={(event) => onFormChange({ ...form, accessToken: event.target.value })}
              />
              {connection ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    setIsReplacingToken(false);
                    onFormChange({ ...form, accessToken: "" });
                  }}
                >
                  {intl.formatMessage(contentfulConnectionPanelMessages.cancel)}
                </Button>
              ) : null}
            </Row>
          </Field>
        ) : (
          <Field density="compact">
            <FieldLabel>
              {intl.formatMessage(contentfulConnectionPanelMessages.cmaTokenLabel)}
            </FieldLabel>
            <ContentfulTokenGuidance />
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              align="start"
              onClick={() => setIsReplacingToken(true)}
            >
              {intl.formatMessage(contentfulConnectionPanelMessages.replaceToken)}
            </Button>
          </Field>
        )}
        <Field density="compact">
          <FieldLabel id={contentTypesFieldId}>
            {intl.formatMessage(contentfulConnectionPanelMessages.contentTypesLabel)}
          </FieldLabel>
          <ContentTypePicker
            contentTypes={discoveredContentTypes}
            disabled={disabled}
            isLoading={discoveryQuery.isFetching}
            loadError={discoveryQuery.error?.message ?? null}
            labelledBy={contentTypesFieldId}
            selectedIds={form.contentTypeIds}
            onChange={(contentTypeIds) => onFormChange({ ...form, contentTypeIds })}
            requiresCredentials={!canDiscoverContentTypes}
          />
          {discoveredContentTypes.length > 0 ? (
            <FieldDescription>
              {intl.formatMessage(contentfulConnectionPanelMessages.contentTypesHint)}
            </FieldDescription>
          ) : null}
        </Field>
      </Rows>

      {connection?.webhook ? (
        <Text tagName="div" size="small">
          <Title tagName="h4" typographyRole="group-title">
            <FormattedMessage {...contentfulConnectionPanelMessages.webhookHeading} />
          </Title>
          <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
            <FormattedMessage {...contentfulConnectionPanelMessages.webhookDescription} />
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
                {intl.formatMessage(contentfulConnectionPanelMessages.registrationStatus, {
                  status: intl.formatMessage(
                    connection.webhook.providerWebhookId
                      ? contentfulConnectionPanelMessages.registrationRegistered
                      : connection.webhook.lastError
                        ? contentfulConnectionPanelMessages.registrationNotRegistered
                        : contentfulConnectionPanelMessages.registrationPending,
                  ),
                })}
              </Text>
              <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                {intl.formatMessage(contentfulConnectionPanelMessages.webhookUrl, {
                  url:
                    connection.webhook.url ??
                    intl.formatMessage(contentfulConnectionPanelMessages.webhookUrlUnset),
                })}
              </Text>
              {connection.webhook.providerWebhookId ? (
                <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                  {intl.formatMessage(contentfulConnectionPanelMessages.contentfulWebhookId, {
                    webhookId: connection.webhook.providerWebhookId,
                  })}
                </Text>
              ) : null}
              {lastWebhookSecret ? (
                <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                  {intl.formatMessage(contentfulConnectionPanelMessages.webhookSecret, {
                    secret: lastWebhookSecret,
                  })}
                </Text>
              ) : null}
              {connection.webhook.lastError ? (
                <Text tagName="span" tone="critical" size="inherit">
                  {connection.webhook.lastError}
                </Text>
              ) : null}
              <Text tagName="span" size="inherit">
                {connection.webhook.lastDeliveredAt
                  ? intl.formatMessage(contentfulConnectionPanelMessages.lastDeliveryAt, {
                      timestamp: connection.webhook.lastDeliveredAt,
                    })
                  : intl.formatMessage(contentfulConnectionPanelMessages.lastDeliveryNone)}
              </Text>
            </Box>
          </Box>
        </Text>
      ) : null}

      <Row spacing="1u" alignX="end" constrainChildren={false}>
        {connection ? (
          <DisconnectContentful
            connection={connection}
            disabled={disabled || isSaving}
            onDisconnected={onDisconnected}
            organizationSlug={organizationSlug}
            failure={failure}
          />
        ) : null}
        <Button
          type="button"
          pending={isSaving}
          pendingLabel={intl.formatMessage(contentfulConnectionPanelMessages.saving)}
          disabled={disabled || !canSaveContentfulConnection}
          onClick={onSave}
        >
          <FloppyDiskIcon data-icon="inline-start" />
          {connection
            ? intl.formatMessage(contentfulConnectionPanelMessages.updateConnection)
            : intl.formatMessage(contentfulConnectionPanelMessages.saveConnection)}
        </Button>
      </Row>
    </Rows>
  );
}
