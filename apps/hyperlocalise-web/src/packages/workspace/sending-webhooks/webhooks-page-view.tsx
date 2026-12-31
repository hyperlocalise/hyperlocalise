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

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PageHeader } from "@/components/ui/page-header";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { CreateWebhookDialog, type WebhookProjectOption } from "./create-webhook-dialog";
import { WebhookEndpointsTable } from "./webhook-endpoints-table";
import { WebhooksEmptyState } from "./webhooks-empty-state";
import type { WebhookDelivery, WebhookEndpoint, WebhookInput } from "./webhooks";
import { webhooksPageContentMessages as messages } from "./webhooks.messages";

type RevealedSecret = { url: string; secret: string; previousSecretExpiresAt: string | null };

/** What people are asked before it happens, because it can't be taken back. */
type Question = { endpointId: string; change: "turnOff" | "rotate" };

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
  const [asking, setAsking] = useState<Question | null>(null);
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
    onDone: async () => {
      setAsking(null);
      await onReload();
    },
    onFail: ({ endpointId }, error) => {
      setAsking(null);
      showFailure(endpointId, messages.updateFailed, actionFailed(error));
    },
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
      setAsking(null);
      const url = endpoints.find(({ id }) => id === endpointId)?.url ?? "";
      setRevealedSecret({ url, ...rotated });
      await onReload();
    },
    onFail: (endpointId, error) => {
      setAsking(null);
      showFailure(endpointId, messages.rotateFailed, actionFailed(error));
    },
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

  const askedEndpoint = endpoints.find(({ id }) => id === asking?.endpointId);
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
            <LoadingRows
              label={<FormattedMessage {...messages.loading} />}
              density="two-lines"
              value
              frame="outline"
            />
          ) : isError ? (
            <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
          ) : endpoints.length === 0 ? (
            <WebhooksEmptyState onAdd={() => setIsCreateOpen(true)} />
          ) : (
            <WebhookEndpointsTable
              endpoints={endpoints}
              projectNameById={projectNameById}
              openId={expandedId}
              onOpenChange={setExpandedId}
              renderDeliveries={renderDeliveries}
              markAt={(endpointId) => removed.markAt(endpointId) ?? done.markAt(endpointId)}
              isRemoved={(endpointId) => Boolean(removed.markAt(endpointId))}
              failureAt={(endpointId) => (failedEndpointId === endpointId ? failure.notice : null)}
              isBusy={sendTest.isPending || toggleEndpoint.isPending}
              onSendTest={sendTest.start}
              onTurnOn={(endpointId) => toggleEndpoint.start({ endpointId, enabled: true })}
              onTurnOff={(endpointId) => setAsking({ endpointId, change: "turnOff" })}
              onRotateSecret={(endpointId) => setAsking({ endpointId, change: "rotate" })}
              onDelete={setDeletingId}
            />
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
                  date: formatTimestamp(revealedSecret.previousSecretExpiresAt, intl),
                }}
              />
            </Text>
          ) : null}
        </CopyOnceDialog>
      ) : null}

      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={
          <FormattedMessage
            {...(asking?.change === "rotate" ? messages.rotateTitle : messages.turnOffTitle)}
          />
        }
        description={
          <FormattedMessage
            {...(asking?.change === "rotate"
              ? messages.rotateDescription
              : messages.turnOffDescription)}
          />
        }
        confirmLabel={
          <FormattedMessage
            {...(asking?.change === "rotate" ? messages.rotateSecret : messages.disableEndpoint)}
          />
        }
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        pending={rotateSecret.isPending || toggleEndpoint.isPending}
        onConfirm={() => {
          if (!asking) return;
          if (asking.change === "rotate") rotateSecret.start(asking.endpointId);
          else toggleEndpoint.start({ endpointId: asking.endpointId, enabled: false });
        }}
      >
        {askedEndpoint ? (
          <Text size="small" font="mono" breakBehavior="anywhere">
            <bdi dir="ltr">{askedEndpoint.url}</bdi>
          </Text>
        ) : null}
      </ConfirmDialog>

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
