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
import { useState, type ReactNode } from "react";
import { PlusIcon, WebhooksLogoIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import { CreateWebhookDialog, type WebhookProjectOption } from "./create-webhook-dialog";
import { WEBHOOK_EVENTS } from "./webhook-events";
import { WebhooksEmptyState } from "./webhooks-empty-state";
import type { WebhookDelivery, WebhookEndpoint, WebhookInput } from "./webhooks";
import { webhooksPageContentMessages as messages } from "./webhooks.messages";

type RevealedSecret = { url: string; secret: string; previousSecretExpiresAt: string | null };

const NO_ENDPOINTS: WebhookEndpoint[] = [];
const endpointKey = (endpoint: WebhookEndpoint) => endpoint.id;
const errorReason = (error: unknown) => (error instanceof Error ? error.message : undefined);

/** The addresses that hear about changes. An error of an action says the reason in its message. */
export function WebhooksPageView({
  endpoints: loaded,
  isPending,
  isError,
  projects,
  renderDeliveries,
  onRetry,
  onReload,
  onCreate,
  onSetEnabled,
  onSendTest,
  onRotateSecret,
  onDelete,
}: {
  endpoints: readonly WebhookEndpoint[] | undefined;
  isPending: boolean;
  isError: boolean;
  projects: readonly WebhookProjectOption[];
  /** `WebhookDeliveries` of an address, once people ask for them. */
  renderDeliveries: (endpoint: WebhookEndpoint) => ReactNode;
  onRetry: () => void;
  /** Loads the list again after a change. */
  onReload: () => Promise<void>;
  /** The secret is only known now, so the page shows it once. */
  onCreate: (input: WebhookInput) => Promise<{ secret: string }>;
  onSetEnabled: (endpointId: string, enabled: boolean) => Promise<void>;
  onSendTest: (endpointId: string) => Promise<WebhookDelivery>;
  onRotateSecret: (
    endpointId: string,
  ) => Promise<{ secret: string; previousSecretExpiresAt: string | null }>;
  onDelete: (endpointId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<RevealedSecret | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const failure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const [failedEndpointId, setFailedEndpointId] = useState<string | null>(null);
  const done = useDoneMark();
  const showFailure = (endpointId: string, message: MessageDescriptor, reason?: string) => {
    setFailedEndpointId(endpointId);
    failure.show(intl.formatMessage(message), reason);
  };
  const actionFailed = (error: unknown) =>
    errorReason(error) || intl.formatMessage(messages.actionFailed);

  const projectNameById = new Map(projects.map((project) => [project.id, project.name]));
  const removed = useRemovedRow(loaded ?? NO_ENDPOINTS, endpointKey);
  const endpoints = removed.rows;

  const toggleEndpoint = useAction({
    onStart: failure.clear,
    run: (input: { endpointId: string; enabled: boolean }) =>
      onSetEnabled(input.endpointId, input.enabled),
    onDone: onReload,
    onFail: ({ endpointId }, error) =>
      showFailure(endpointId, messages.updateFailed, actionFailed(error)),
  });

  const sendTest = useAction({
    onStart: failure.clear,
    run: onSendTest,
    onDone: (delivery, endpointId: string) => {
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
    },
    onFail: (endpointId, error) =>
      showFailure(endpointId, messages.testFailed, actionFailed(error)),
  });

  const rotateSecret = useAction({
    onStart: failure.clear,
    run: onRotateSecret,
    onDone: async (rotated, endpointId: string) => {
      const url = endpoints.find(({ id }) => id === endpointId)?.url ?? "";
      setRevealedSecret({ url, ...rotated });
      await onReload();
    },
    onFail: (endpointId, error) =>
      showFailure(endpointId, messages.rotateFailed, actionFailed(error)),
  });

  const deleteEndpoint = useAction({
    onStart: deleteFailure.clear,
    run: onDelete,
    onDone: async (_result, endpointId: string) => {
      const endpoint = endpoints.find(({ id }) => id === endpointId);
      if (endpoint) {
        removed.remove(endpoint, intl.formatMessage(doneMarkMessages.removed));
      }
      setDeletingId(null);
      await onReload();
    },
    onFail: (_endpointId, error) =>
      deleteFailure.show(intl.formatMessage(messages.deleteFailed), errorReason(error)),
  });

  const isEmpty = !isPending && !isError && endpoints.length === 0;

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
          {isPending ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </Text>
          ) : isError ? (
            <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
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
                            onClick={() => sendTest.start(endpoint.id)}
                          >
                            <FormattedMessage {...messages.sendTest} />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={toggleEndpoint.isPending}
                            onClick={() =>
                              toggleEndpoint.start({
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
                            onClick={() => rotateSecret.start(endpoint.id)}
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
                    {expandedId === endpoint.id && !removed.markAt(endpoint.id)
                      ? renderDeliveries(endpoint)
                      : null}
                  </Box>
                </ListItem>
              ))}
            </List>
          )}
        </Box>
      </Rows>

      {isCreateOpen ? (
        <CreateWebhookDialog
          projects={projects}
          onClose={() => setIsCreateOpen(false)}
          onCreate={async (input) => {
            const { secret } = await onCreate(input);
            setIsCreateOpen(false);
            setRevealedSecret({ url: input.url, secret, previousSecretExpiresAt: null });
            void onReload();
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
          deleteFailure.clear();
        }}
        title={<FormattedMessage {...messages.deleteDialogTitle} />}
        description={<FormattedMessage {...messages.deleteDialogDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteEndpoint} />}
        pending={deleteEndpoint.isPending}
        failure={deleteFailure.notice}
        onConfirm={() => {
          if (deletingId) deleteEndpoint.start(deletingId);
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
