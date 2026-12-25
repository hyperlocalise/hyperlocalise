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
import { useEffect, useState } from "react";
import { CheckCircleIcon, CheckIcon, FloppyDiskIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createApiClient } from "@/lib/api-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { CanvaConnectionSummary } from "@/lib/canva/types";

import { ConnectionDisconnectDialog } from "./connection-disconnect-dialog";
import { connectionDisconnectDialogMessages as disconnectMessages } from "./connection-disconnect-dialog.messages";
import { canvaConnectionPanelMessages } from "./canva-connection-panel.messages";
import { CollapsibleIntegrationRow } from "./integration-row";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";

const api = createApiClient();
const REQUIRED_API_KEY_PERMISSIONS = ["files:read", "files:write", "jobs:read", "jobs:write"];

function isLocalHostName(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

type CanvaConnectionForm = {
  displayName: string;
  apiKeyId: string;
};

const emptyForm = (): CanvaConnectionForm => ({
  displayName: "Canva",
  apiKeyId: "",
});

export function useCanvaConnections(organizationSlug: string) {
  const intl = useIntl();

  return useQuery({
    queryKey: ["canva-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["canva-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(canvaConnectionPanelMessages.fetchFailed));
      }
      const body = await response.json();
      return body.canvaConnections as CanvaConnectionSummary[];
    },
  });
}

export function CanvaConnectionPanel({
  organizationSlug,
  disabled,
  isLast = false,
  claimId,
}: {
  organizationSlug: string;
  disabled?: boolean;
  isLast?: boolean;
  claimId?: string | null;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const connectionsQuery = useCanvaConnections(organizationSlug);
  const [disconnecting, setDisconnecting] = useState<{ id: string; name: string } | null>(null);
  const [expanded, setExpanded] = useState(Boolean(claimId));
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<CanvaConnectionForm>(emptyForm);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [showLocalTokenActions, setShowLocalTokenActions] = useState(false);

  useEffect(() => {
    setShowLocalTokenActions(isLocalHostName(window.location.hostname));
  }, []);

  const apiKeysQuery = useQuery({
    queryKey: ["api-keys", organizationSlug],
    queryFn: async () => {
      try {
        const body = await goSvcClient.apiKey.list(organizationSlug);
        return (body.apiKeys ?? []).filter(
          (apiKey) =>
            !apiKey.revokedAt &&
            REQUIRED_API_KEY_PERMISSIONS.every((permission) =>
              apiKey.permissions.includes(permission),
            ),
        );
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(canvaConnectionPanelMessages.fetchFailed)),
          { cause: error },
        );
      }
    },
    enabled: expanded,
  });

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: CanvaConnectionForm) => {
      const displayName = payload.displayName.trim();
      if (!displayName) {
        throw new Error(intl.formatMessage(canvaConnectionPanelMessages.displayNameRequired));
      }
      if (!payload.apiKeyId) {
        throw new Error(intl.formatMessage(canvaConnectionPanelMessages.apiKeyRequired));
      }

      const response = await api.api.orgs[":organizationSlug"]["canva-connections"].$post({
        param: { organizationSlug },
        json: {
          displayName,
          apiKeyId: payload.apiKeyId,
          enabled: true,
        },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        throw new Error(
          body?.message || intl.formatMessage(canvaConnectionPanelMessages.saveFailed),
        );
      }
      return response.json() as Promise<{
        canvaConnection: CanvaConnectionSummary;
        connectionToken: string;
      }>;
    },
    onSuccess: async (result) => {
      setAdding(false);
      setForm(emptyForm());
      if (isLocalHostName(window.location.hostname)) {
        setRevealedToken(result.connectionToken);
      }
      await queryClient.invalidateQueries({
        queryKey: ["canva-connections", organizationSlug],
      });
      done.show(intl.formatMessage(doneMarkMessages.added), result.canvaConnection.id);
    },
    onError: (error) => {
      failure.show(intl.formatMessage(canvaConnectionPanelMessages.saveFailed), error);
    },
  });

  const deleteMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      const response = await api.api.orgs[":organizationSlug"]["canva-connections"][
        ":connectionId"
      ].$delete({
        param: { organizationSlug, connectionId },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        throw new Error(body?.message ?? "");
      }
    },
    onSuccess: async () => {
      setDisconnecting(null);
      await queryClient.invalidateQueries({
        queryKey: ["canva-connections", organizationSlug],
      });
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const regenerateMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      const response = await api.api.orgs[":organizationSlug"]["canva-connections"][
        ":connectionId"
      ]["regenerate-token"].$post({
        param: { organizationSlug, connectionId },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        throw new Error(
          body?.message || intl.formatMessage(canvaConnectionPanelMessages.regenerateFailed),
        );
      }
      return response.json() as Promise<{
        canvaConnection: CanvaConnectionSummary;
        connectionToken: string;
      }>;
    },
    onSuccess: async (result) => {
      setRevealedToken(result.connectionToken);
      await queryClient.invalidateQueries({
        queryKey: ["canva-connections", organizationSlug],
      });
    },
    onError: (error) => {
      failure.show(intl.formatMessage(canvaConnectionPanelMessages.regenerateFailed), error);
    },
  });

  const authorizeMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (connectionId: string) => {
      if (!claimId) {
        throw new Error(intl.formatMessage(canvaConnectionPanelMessages.claimMissing));
      }
      const response = await api.api.orgs[":organizationSlug"]["canva-connections"][
        ":connectionId"
      ]["complete-claim"].$post({
        param: { organizationSlug, connectionId },
        json: { claimId },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        throw new Error(
          body?.message || intl.formatMessage(canvaConnectionPanelMessages.authorizeFailed),
        );
      }
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["canva-connections", organizationSlug],
      });
    },
    onError: (error) => {
      failure.show(intl.formatMessage(canvaConnectionPanelMessages.authorizeFailed), error);
    },
  });

  const connections = connectionsQuery.data ?? [];
  const isConnected = connections.length > 0;
  const showForm = adding || connections.length === 0;
  const apiKeys = apiKeysQuery.data ?? [];
  const apiKeyItems = apiKeys.map((apiKey) => ({ value: apiKey.id, label: apiKey.name }));
  const selectedApiKeyLabel = form.apiKeyId
    ? (apiKeyItems.find((item) => item.value === form.apiKeyId)?.label ?? form.apiKeyId)
    : undefined;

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
    <>
      <CollapsibleIntegrationRow
        name={intl.formatMessage(canvaConnectionPanelMessages.rowName)}
        description={
          connectionsQuery.isError
            ? intl.formatMessage(canvaConnectionPanelMessages.fetchFailed)
            : intl.formatMessage(canvaConnectionPanelMessages.rowDescription)
        }
        loadFailed={connectionsQuery.isError}
        failure={failure.notice}
        done={done.markAt()}
        icon={<IntegrationLogo src="/images/canva-logo.svg" />}
        isConnected={isConnected}
        userIsAdmin={!disabled}
        expanded={expanded}
        onExpandedChange={handleExpandedChange}
        isLoading={connectionsQuery.isLoading}
        isLast={isLast}
      >
        <Rows spacing="3u">
          {authorizeMutation.isSuccess ? (
            <Alert intent="success" size="compact" announce="polite">
              <CheckCircleIcon weight="fill" aria-hidden />
              <AlertDescription>
                <FormattedMessage {...canvaConnectionPanelMessages.authorizeSucceeded} />
              </AlertDescription>
            </Alert>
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
                    {showLocalTokenActions ? (
                      <Text size="xsmall" tone="subtle">
                        {intl.formatMessage(canvaConnectionPanelMessages.tokenPrefix, {
                          prefix: connection.connectionTokenPrefix,
                        })}
                      </Text>
                    ) : null}
                    {connection.canvaBrandId ? (
                      <Text size="small" tone="subtle">
                        {intl.formatMessage(canvaConnectionPanelMessages.brandBound, {
                          brandId: connection.canvaBrandId,
                        })}
                      </Text>
                    ) : null}
                  </Box>
                  <Row spacing="1u" alignY="center" width="auto">
                    {done.markAt(connection.id)}
                    {connection.enabled ? (
                      <Badge variant="secondary">
                        <FormattedMessage {...canvaConnectionPanelMessages.enabled} />
                      </Badge>
                    ) : null}
                    {claimId ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={disabled || authorizeMutation.isPending}
                        onClick={() => authorizeMutation.mutate(connection.id)}
                      >
                        <FormattedMessage {...canvaConnectionPanelMessages.authorize} />
                      </Button>
                    ) : null}
                    {showLocalTokenActions ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled || regenerateMutation.isPending}
                        onClick={() => regenerateMutation.mutate(connection.id)}
                      >
                        <FormattedMessage {...canvaConnectionPanelMessages.regenerate} />
                      </Button>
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
                <FormattedMessage {...canvaConnectionPanelMessages.addConnection} />
              </Button>
            </Row>
          ) : null}

          {showForm ? (
            <Box display="grid" spacing="1.5u">
              <Field>
                <FieldLabel>
                  <FormattedMessage {...canvaConnectionPanelMessages.displayNameLabel} />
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
                  <FormattedMessage {...canvaConnectionPanelMessages.apiKeyLabel} />
                </FieldLabel>
                <Select
                  value={form.apiKeyId || null}
                  items={apiKeyItems}
                  disabled={disabled || saveMutation.isPending || apiKeys.length === 0}
                  onValueChange={(value) => {
                    if (typeof value === "string") {
                      setForm((current) => ({ ...current, apiKeyId: value }));
                    }
                  }}
                >
                  <SelectTrigger width="full">
                    <SelectValue
                      placeholder={intl.formatMessage(
                        canvaConnectionPanelMessages.apiKeyPlaceholder,
                      )}
                    >
                      {selectedApiKeyLabel}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {apiKeys.map((apiKey) => (
                      <SelectItem key={apiKey.id} value={apiKey.id} label={apiKey.name}>
                        {apiKey.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Text size="small" tone="subtle">
                  {apiKeys.length === 0 ? (
                    <FormattedMessage {...canvaConnectionPanelMessages.noEligibleApiKeys} />
                  ) : (
                    <FormattedMessage {...canvaConnectionPanelMessages.apiKeyHelp} />
                  )}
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
                    <FormattedMessage {...canvaConnectionPanelMessages.cancel} />
                  </Button>
                ) : null}
                <Button
                  type="button"
                  disabled={disabled || saveMutation.isPending}
                  onClick={() => saveMutation.mutate(form)}
                >
                  <FloppyDiskIcon />
                  <FormattedMessage {...canvaConnectionPanelMessages.save} />
                </Button>
              </Row>
            </Box>
          ) : null}
        </Rows>
        <ConnectionDisconnectDialog
          name={disconnecting?.name ?? null}
          service="Canva"
          description={<FormattedMessage {...canvaConnectionPanelMessages.disconnectBody} />}
          warning={<FormattedMessage {...canvaConnectionPanelMessages.disconnectWarning} />}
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

      <Dialog
        open={revealedToken !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRevealedToken(null);
          }
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...canvaConnectionPanelMessages.tokenDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...canvaConnectionPanelMessages.tokenDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Input
            readOnly
            aria-label={intl.formatMessage(canvaConnectionPanelMessages.tokenFieldName)}
            value={revealedToken ?? ""}
          />
          <DialogFooter>
            <CopyButton value={revealedToken ?? ""} size="default">
              <FormattedMessage {...canvaConnectionPanelMessages.copyToken} />
            </CopyButton>
            <Button
              type="button"
              onClick={() => {
                setRevealedToken(null);
              }}
            >
              <CheckIcon data-icon="inline-start" />
              <FormattedMessage {...canvaConnectionPanelMessages.done} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
