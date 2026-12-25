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
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeader } from "@/components/ui/page-header";
import { useState } from "react";
import { PlusIcon, WebhooksLogoIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { WebhookEndpoint } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { WebhookDeliverySummary } from "@/lib/outbound-webhooks/webhook-endpoints";
import { List, ListItem } from "@/components/ui/list";

import { SettingsPageBody } from "./settings-page-chrome";
import { WEBHOOK_EVENTS } from "./webhook-events";
import {
  CreateWebhookEndpointDialog,
  type WebhookProjectOption,
} from "./create-webhook-endpoint-dialog";
import { WebhooksEmptyState } from "./webhooks-empty-state";
import { webhooksPageContentMessages as messages } from "./webhooks-page-content.messages";

const endpointsQueryKey = (organizationSlug: string) => ["webhook-endpoints", organizationSlug];
const deliveriesQueryKey = (organizationSlug: string, endpointId: string) => [
  "webhook-endpoints",
  organizationSlug,
  endpointId,
  "deliveries",
];

function useWebhookProjects(organizationSlug: string) {
  return useQuery({
    queryKey: ["translation-projects", organizationSlug],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects.$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        // An empty list would be kept as the workspace's projects, which other pages read too.
        throw new Error(`Projects could not be loaded (${response.status})`);
      }
      return ((await response.json()).projects ?? []) as WebhookProjectOption[];
    },
  });
}

type RevealedSecret = { url: string; secret: string; previousSecretExpiresAt: string | null };

const DELIVERY_STATUS_LABELS: Record<WebhookDeliverySummary["status"], MessageDescriptor> = {
  succeeded: messages.deliverySucceeded,
  pending: messages.deliveryPending,
  failed: messages.deliveryFailed,
};

const NO_ENDPOINTS: WebhookEndpoint[] = [];
const endpointKey = (endpoint: WebhookEndpoint) => endpoint.id;

export function WebhooksSettingsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<RevealedSecret | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { client, loading: sessionLoading } = useGoSvcClient();
  const failure = useFailureNotice();
  const [failedEndpointId, setFailedEndpointId] = useState<string | null>(null);
  const done = useDoneMark();
  const showFailure = (endpointId: string, message: MessageDescriptor, reason?: string) => {
    setFailedEndpointId(endpointId);
    failure.show(intl.formatMessage(message), reason);
  };

  const projectsQuery = useWebhookProjects(organizationSlug);
  const projectNameById = new Map(
    (projectsQuery.data ?? []).map((project) => [project.id, project.name]),
  );

  const endpointsQuery = useQuery({
    queryKey: endpointsQueryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listWebhookEndpoints(organizationSlug, { signal }),
  });

  const removed = useRemovedRow(endpointsQuery.data ?? NO_ENDPOINTS, endpointKey);
  const endpoints = removed.rows;

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: endpointsQueryKey(organizationSlug) });

  const toggleEndpoint = useMutation({
    onMutate: failure.clear,
    mutationFn: (input: { endpointId: string; enabled: boolean }) =>
      client.settings.updateWebhookEndpoint(organizationSlug, input.endpointId, {
        enabled: input.enabled,
      }),
    onSuccess: invalidate,
    onError: (error, { endpointId }) =>
      showFailure(
        endpointId,
        messages.updateFailed,
        goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)),
      ),
  });

  const sendTest = useMutation({
    onMutate: failure.clear,
    mutationFn: async (endpointId: string) => {
      const response = await apiClient.api.orgs[":organizationSlug"]["webhook-endpoints"][
        ":endpointId"
      ].test.$post({ param: { organizationSlug, endpointId } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.actionFailed));
      }
      return { endpointId, delivery: (await response.json()).webhookDelivery };
    },
    onSuccess: async ({ endpointId, delivery }) => {
      setExpandedId(endpointId);
      if (delivery.status === "succeeded") {
        done.show(intl.formatMessage(messages.testSucceeded), endpointId);
      } else {
        const reason = delivery.lastError ?? delivery.lastResponseStatus;
        showFailure(
          endpointId,
          messages.testFailed,
          reason ? intl.formatMessage(messages.testFailedReason, { reason }) : undefined,
        );
      }
      await queryClient.invalidateQueries({
        queryKey: deliveriesQueryKey(organizationSlug, endpointId),
      });
    },
    onError: (error, endpointId) => showFailure(endpointId, messages.testFailed, error.message),
  });

  const rotateSecret = useMutation({
    onMutate: failure.clear,
    // No grace period given: the old secret keeps signing for the default day.
    mutationFn: async (endpointId: string) => {
      const rotated = await client.settings.rotateWebhookSecret(organizationSlug, endpointId);
      const url = endpoints.find(({ id }) => id === endpointId)?.url ?? "";
      setRevealedSecret({ url, ...rotated });
    },
    onSuccess: invalidate,
    onError: (error, endpointId) =>
      showFailure(
        endpointId,
        messages.rotateFailed,
        goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)),
      ),
  });

  const deleteEndpoint = useMutation({
    mutationFn: (endpointId: string) =>
      client.settings.deleteWebhookEndpoint(organizationSlug, endpointId),
    onSuccess: async (_data, endpointId) => {
      const endpoint = endpoints.find(({ id }) => id === endpointId);
      if (endpoint) {
        removed.remove(endpoint, intl.formatMessage(doneMarkMessages.removed));
      }
      setDeletingId(null);
      await invalidate();
    },
  });

  const isEmpty = endpointsQuery.isSuccess && endpoints.length === 0;

  return (
    <SettingsPageBody width="wide" data-testid="page-webhooks">
      <Rows spacing="4u">
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.pageTitle} />}
          description={<FormattedMessage {...messages.pageDescription} />}
          actions={
            !isEmpty ? (
              <Button type="button" onClick={() => setIsCreateOpen(true)}>
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addButton} />
              </Button>
            ) : null
          }
        />

        <Box tagName="section" aria-label={intl.formatMessage(messages.sectionAriaLabel)}>
          {endpointsQuery.isPending ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </Text>
          ) : endpointsQuery.isError ? (
            <LoadError
              title={<FormattedMessage {...messages.loadFailed} />}
              onRetry={() => void endpointsQuery.refetch()}
            />
          ) : endpoints.length === 0 ? (
            <WebhooksEmptyState onAdd={() => setIsCreateOpen(true)} />
          ) : (
            <List variant="divided" frame="outline">
              {endpoints.map((endpoint) => (
                <ListItem key={endpoint.id}>
                  <Box display="grid" spacing="1.5u">
                    <Row
                      spacing="1.5u"
                      alignX="spaceBetween"
                      alignY="start"
                      wrap="wrap"
                      constrainChildren={false}
                      width="auto"
                    >
                      <Box display="grid" minWidth="0" spacing="0.5u">
                        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                          <Text tagName="span" lineClamp={1} font="mono" size="small">
                            {endpoint.url}
                          </Text>
                          {removed.markAt(endpoint.id)}
                        </Row>
                        {endpoint.description ? (
                          <Text size="small" tone="subtle">
                            {endpoint.description}
                          </Text>
                        ) : null}
                        <Row
                          spacing="1u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                          width="auto"
                        >
                          <EndpointStatusBadge endpoint={endpoint} />
                          {endpoint.projectId ? (
                            <Badge variant="outline">
                              {projectNameById.get(endpoint.projectId) ?? endpoint.projectId}
                            </Badge>
                          ) : null}
                          {endpoint.previousSecretExpiresAt ? (
                            <Badge variant="outline">
                              <FormattedMessage
                                {...messages.previousSecretActive}
                                values={{
                                  date: intl.formatDate(endpoint.previousSecretExpiresAt, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }),
                                }}
                              />
                            </Badge>
                          ) : null}
                          {endpoint.eventTypes.length === 0 ? (
                            <Badge variant="outline">
                              <FormattedMessage {...messages.allEvents} />
                            </Badge>
                          ) : (
                            endpoint.eventTypes.map((eventType) => (
                              <Badge key={eventType} variant="outline">
                                <FormattedMessage {...WEBHOOK_EVENTS[eventType].label} />
                              </Badge>
                            ))
                          )}
                        </Row>
                      </Box>
                      {removed.markAt(endpoint.id) ? null : (
                        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!endpoint.enabled || sendTest.isPending}
                            done={done.labelAt(endpoint.id)}
                            onClick={() => sendTest.mutate(endpoint.id)}
                          >
                            <FormattedMessage {...messages.sendTest} />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={toggleEndpoint.isPending}
                            onClick={() =>
                              toggleEndpoint.mutate({
                                endpointId: endpoint.id,
                                enabled: !endpoint.enabled,
                              })
                            }
                          >
                            <FormattedMessage
                              {...(endpoint.enabled
                                ? messages.disableEndpoint
                                : messages.enableEndpoint)}
                            />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={rotateSecret.isPending}
                            onClick={() => rotateSecret.mutate(endpoint.id)}
                          >
                            <FormattedMessage {...messages.rotateSecret} />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setExpandedId((current) =>
                                current === endpoint.id ? null : endpoint.id,
                              )
                            }
                          >
                            <FormattedMessage
                              {...(expandedId === endpoint.id
                                ? messages.hideDeliveries
                                : messages.showDeliveries)}
                            />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => setDeletingId(endpoint.id)}
                          >
                            <FormattedMessage {...messages.deleteEndpoint} />
                          </Button>
                        </Row>
                      )}
                    </Row>
                    {failedEndpointId === endpoint.id ? failure.notice : null}
                    {removed.markAt(endpoint.id) ? null : (
                      <Text size="small" tone="subtle">
                        <FormattedMessage {...messages.endpointActionHelp} />
                      </Text>
                    )}
                    {expandedId === endpoint.id && !removed.markAt(endpoint.id) ? (
                      <EndpointDeliveries
                        organizationSlug={organizationSlug}
                        endpointId={endpoint.id}
                        endpointEnabled={endpoint.enabled}
                      />
                    ) : null}
                  </Box>
                </ListItem>
              ))}
            </List>
          )}
        </Box>
      </Rows>

      {isCreateOpen ? (
        <CreateWebhookEndpointDialog
          organizationSlug={organizationSlug}
          projects={projectsQuery.data ?? []}
          onClose={() => setIsCreateOpen(false)}
          onCreated={(created) => {
            setIsCreateOpen(false);
            setRevealedSecret({ ...created, previousSecretExpiresAt: null });
            void invalidate();
          }}
        />
      ) : null}

      {revealedSecret ? (
        <CopyOnceDialog
          title={<FormattedMessage {...messages.secretDialogTitle} />}
          description={<FormattedMessage {...messages.secretDialogDescription} />}
          label={revealedSecret.url}
          value={revealedSecret.secret}
          copyLabel={<FormattedMessage {...messages.copySecret} />}
          dismissDescription={<FormattedMessage {...messages.secretLost} />}
          onClose={() => setRevealedSecret(null)}
        >
          {revealedSecret.previousSecretExpiresAt ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...messages.previousSecretValidUntil}
                values={{
                  date: intl.formatDate(revealedSecret.previousSecretExpiresAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }}
              />
            </Text>
          ) : null}
        </CopyOnceDialog>
      ) : null}

      <DeleteDialog
        open={deletingId !== null}
        onOpenChange={(open) => {
          if (open) return;
          setDeletingId(null);
          deleteEndpoint.reset();
        }}
        title={<FormattedMessage {...messages.deleteDialogTitle} />}
        description={<FormattedMessage {...messages.deleteDialogDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteEndpoint} />}
        pending={deleteEndpoint.isPending}
        failure={
          deleteEndpoint.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={goSvcErrorMessage(deleteEndpoint.error, "")}
            />
          ) : null
        }
        onConfirm={() => {
          if (deletingId) deleteEndpoint.mutate(deletingId);
        }}
      >
        <DeleteDialogAffected
          title={<FormattedMessage {...messages.deleteAddress} />}
          items={endpoints
            .filter(({ id }) => id === deletingId)
            .map(({ id, url }) => ({ id, name: <bdi dir="ltr">{url}</bdi> }))}
          icon={WebhooksLogoIcon}
        />
      </DeleteDialog>
    </SettingsPageBody>
  );
}

function EndpointStatusBadge({ endpoint }: { endpoint: WebhookEndpoint }) {
  if (endpoint.enabled) {
    return (
      <StatusBadge status="done">
        <FormattedMessage {...messages.statusEnabled} />
      </StatusBadge>
    );
  }
  return (
    <StatusBadge status={endpoint.disabledReason === "too_many_failures" ? "failed" : "stopped"}>
      <FormattedMessage
        {...(endpoint.disabledReason === "too_many_failures"
          ? messages.statusAutoDisabled
          : messages.statusDisabled)}
      />
    </StatusBadge>
  );
}

function EndpointDeliveries({
  organizationSlug,
  endpointId,
  endpointEnabled,
}: {
  organizationSlug: string;
  endpointId: string;
  endpointEnabled: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const redeliver = useMutation({
    onMutate: failure.clear,
    mutationFn: (deliveryId: string) =>
      client.settings.redeliverWebhookDelivery(organizationSlug, endpointId, deliveryId),
    onSuccess: async (_data, deliveryId) => {
      await queryClient.invalidateQueries({
        queryKey: deliveriesQueryKey(organizationSlug, endpointId),
      });
      done.show(intl.formatMessage(messages.redeliverQueued), deliveryId);
    },
    onError: (error) =>
      failure.show(
        intl.formatMessage(messages.redeliverFailed),
        goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)),
      ),
  });
  const deliveriesQuery = useQuery({
    queryKey: deliveriesQueryKey(organizationSlug, endpointId),
    enabled: !sessionLoading,
    queryFn: ({ signal }) =>
      client.settings.listWebhookDeliveries(organizationSlug, endpointId, { signal }),
  });

  const deliveries = deliveriesQuery.data ?? [];
  if (deliveriesQuery.isPending) {
    return null;
  }
  if (deliveriesQuery.isError) {
    return (
      <Text size="small" tone="critical">
        <FormattedMessage {...messages.actionFailed} />
      </Text>
    );
  }
  if (deliveries.length === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noDeliveries} />
      </Text>
    );
  }

  return (
    <Box background="muted" padding="1u" borderRadius="standard">
      <List spacing="0.5u" size="xsmall">
        {deliveries.map((delivery) => (
          <ListItem key={delivery.id}>
            <Row
              spacing="1.5u"
              spacingY="0.5u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
            >
              <Text tagName="span" font="mono" size="inherit">
                {delivery.eventType}
              </Text>
              <StatusBadge
                status={
                  delivery.status === "succeeded"
                    ? "done"
                    : delivery.status === "pending"
                      ? "queued"
                      : "failed"
                }
              >
                <FormattedMessage {...DELIVERY_STATUS_LABELS[delivery.status]} />
              </StatusBadge>
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...messages.deliveryAttempts}
                  values={{ count: delivery.attemptCount }}
                />
              </Text>
              {delivery.lastResponseStatus || delivery.lastError ? (
                <Text tagName="span" font="mono" tone="subtle" size="inherit">
                  {delivery.lastResponseStatus ?? delivery.lastError}
                </Text>
              ) : null}
              <Text tagName="span" tone="subtle" size="inherit">
                {intl.formatDate(delivery.createdAt, { dateStyle: "medium", timeStyle: "short" })}
              </Text>
              {done.markAt(delivery.id)}
              {delivery.status !== "pending" && delivery.eventId !== null && endpointEnabled ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={redeliver.isPending}
                  onClick={() => redeliver.mutate(delivery.id)}
                >
                  <FormattedMessage {...messages.redeliver} />
                </Button>
              ) : (
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage
                    {...(delivery.eventId === null
                      ? messages.testRedeliveryUnavailable
                      : delivery.status === "pending"
                        ? messages.pendingRedeliveryUnavailable
                        : messages.disabledRedeliveryUnavailable)}
                  />
                </Text>
              )}
            </Row>
            {redeliver.variables === delivery.id && failure.notice ? (
              <Box paddingY="1u">{failure.notice}</Box>
            ) : null}
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
