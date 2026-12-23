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
import {
  ArrowRightIcon,
  BracketsCurlyIcon,
  CheckIcon,
  CopyIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Label } from "@/components/ui/label";
import { Column } from "@/components/ui/layout/column";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { CONTENT_CHANGE_EVENT_TYPES } from "@/lib/content-change-events/content-change-events-contract";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { WebhookEndpoint } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JOB_CHANGE_EVENT_TYPES } from "@/lib/job-change-events/job-change-events-contract";
import type { WebhookDeliverySummary } from "@/lib/outbound-webhooks/webhook-endpoints";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";
import { List, ListItem } from "@/components/ui/list";

import { SettingsPageBody, SettingsPageHeader } from "./settings-page-chrome";
import { webhooksPageContentMessages as messages } from "./webhooks-page-content.messages";

const endpointsQueryKey = (organizationSlug: string) => ["webhook-endpoints", organizationSlug];
const deliveriesQueryKey = (organizationSlug: string, endpointId: string) => [
  "webhook-endpoints",
  organizationSlug,
  endpointId,
  "deliveries",
];

const ALL_PROJECTS_VALUE = "all";

type WebhookProjectOption = { id: string; name: string };

function useWebhookProjects(organizationSlug: string) {
  return useQuery({
    queryKey: ["translation-projects", organizationSlug],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects.$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        return [] as WebhookProjectOption[];
      }
      return ((await response.json()).projects ?? []) as WebhookProjectOption[];
    },
  });
}

const EVENT_LABELS: Record<WebhookEventType, MessageDescriptor> = {
  "job.created": messages.eventCreated,
  "job.status_changed": messages.eventStatusChanged,
  "job.assignee_changed": messages.eventAssigneeChanged,
  "job.due_date_changed": messages.eventDueDateChanged,
  "job.details_changed": messages.eventDetailsChanged,
  "source_file.uploaded": messages.eventSourceFileUploaded,
  "string.added": messages.eventStringAdded,
  "string.updated": messages.eventStringUpdated,
  "string.deleted": messages.eventStringDeleted,
  "translation.updated": messages.eventTranslationUpdated,
  "translation.approved": messages.eventTranslationApproved,
  "translation.deleted": messages.eventTranslationDeleted,
  "file.translated": messages.eventFileTranslated,
  "file.approved": messages.eventFileApproved,
  "project.translated": messages.eventProjectTranslated,
  "project.approved": messages.eventProjectApproved,
};

type RevealedSecret = { secret: string; previousSecretExpiresAt: string | null };

const DELIVERY_STATUS_LABELS: Record<WebhookDeliverySummary["status"], MessageDescriptor> = {
  succeeded: messages.deliverySucceeded,
  pending: messages.deliveryPending,
  failed: messages.deliveryFailed,
};

export function WebhooksSettingsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<RevealedSecret | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { client, loading: sessionLoading } = useGoSvcClient();
  const showActionError = (error: Error) =>
    toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)));

  const projectsQuery = useWebhookProjects(organizationSlug);
  const projectNameById = new Map(
    (projectsQuery.data ?? []).map((project) => [project.id, project.name]),
  );

  const endpointsQuery = useQuery({
    queryKey: endpointsQueryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listWebhookEndpoints(organizationSlug, { signal }),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: endpointsQueryKey(organizationSlug) });

  const toggleEndpoint = useMutation({
    mutationFn: (input: { endpointId: string; enabled: boolean }) =>
      client.settings.updateWebhookEndpoint(organizationSlug, input.endpointId, {
        enabled: input.enabled,
      }),
    onSuccess: invalidate,
    onError: showActionError,
  });

  const sendTest = useMutation({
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
        toast.success(intl.formatMessage(messages.testSucceeded));
      } else {
        toast.error(
          intl.formatMessage(messages.testFailed, {
            reason: delivery.lastError ?? String(delivery.lastResponseStatus ?? ""),
          }),
        );
      }
      await queryClient.invalidateQueries({
        queryKey: deliveriesQueryKey(organizationSlug, endpointId),
      });
    },
    onError: (error) => toast.error(error.message),
  });

  const rotateSecret = useMutation({
    // No grace period given: the old secret keeps signing for the default day.
    mutationFn: (endpointId: string) =>
      client.settings.rotateWebhookSecret(organizationSlug, endpointId),
    onSuccess: async (rotated) => {
      setRevealedSecret(rotated);
      await invalidate();
    },
    onError: showActionError,
  });

  const deleteEndpoint = useMutation({
    mutationFn: (endpointId: string) =>
      client.settings.deleteWebhookEndpoint(organizationSlug, endpointId),
    onSuccess: async () => {
      setDeletingId(null);
      toast.success(intl.formatMessage(messages.deleted));
      await invalidate();
    },
    onError: showActionError,
  });

  const endpoints = endpointsQuery.data ?? [];
  const isEmpty = endpointsQuery.isSuccess && endpoints.length === 0;

  return (
    <SettingsPageBody width="wide" data-testid="page-webhooks">
      <Rows spacing="4u">
        <Row spacing="2u" align="spaceBetween" alignY="start">
          <Column alignY="start">
            <SettingsPageHeader title={intl.formatMessage(messages.pageTitle)} />
            <Text className="mt-1 max-w-2xl" size="small" tone="subtle">
              <FormattedMessage {...messages.pageDescription} />
            </Text>
          </Column>
          {!isEmpty ? (
            <Button type="button" onClick={() => setIsCreateOpen(true)}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addButton} />
            </Button>
          ) : null}
        </Row>

        <section aria-label={intl.formatMessage(messages.sectionAriaLabel)}>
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
            <WebhookEmptyState onAdd={() => setIsCreateOpen(true)} />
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
                        <Text tagName="span" lineClamp={1} font="mono" size="small">
                          {endpoint.url}
                        </Text>
                        {endpoint.description ? (
                          <Text size="small" tone="subtle">
                            {endpoint.description}
                          </Text>
                        ) : null}
                        <Row
                          spacing="0.75u"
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
                                <FormattedMessage {...EVENT_LABELS[eventType]} />
                              </Badge>
                            ))
                          )}
                        </Row>
                      </Box>
                      <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!endpoint.enabled || sendTest.isPending}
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
                    </Row>
                    <Text size="small" tone="subtle">
                      <FormattedMessage {...messages.endpointActionHelp} />
                    </Text>
                    {expandedId === endpoint.id ? (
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
        </section>
      </Rows>

      <CreateEndpointDialog
        open={isCreateOpen}
        organizationSlug={organizationSlug}
        projects={projectsQuery.data ?? []}
        onOpenChange={setIsCreateOpen}
        onCreated={async (secret) => {
          setIsCreateOpen(false);
          setRevealedSecret({ secret, previousSecretExpiresAt: null });
          await invalidate();
        }}
      />

      <SecretDialog revealed={revealedSecret} onClose={() => setRevealedSecret(null)} />

      <Dialog open={deletingId !== null} onOpenChange={(open) => !open && setDeletingId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.deleteDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.deleteDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeletingId(null)}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteEndpoint.isPending}
              onClick={() => {
                if (deletingId) deleteEndpoint.mutate(deletingId);
              }}
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...messages.deleteEndpoint} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsPageBody>
  );
}

function WebhookEmptyState({ onAdd }: { onAdd: () => void }) {
  const intl = useIntl();

  return (
    <section className="overflow-hidden rounded-xl border bg-primary/5">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)] lg:items-center">
        <div className="grid justify-items-start gap-5">
          <Badge variant="outline" className="border-primary/20 bg-background/80 text-primary">
            <FormattedMessage {...messages.emptyEyebrow} />
          </Badge>
          <div className="grid max-w-xl gap-3">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              <FormattedMessage {...messages.emptyTitle} />
            </h2>
            <Text tone="subtle">
              <FormattedMessage {...messages.emptyDescription} />
            </Text>
          </div>
          <Button type="button" size="lg" onClick={onAdd}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.emptyAddEndpoint} />
          </Button>
          <div className="flex max-w-xl items-start gap-2 text-sm text-muted-foreground">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              <FormattedMessage {...messages.emptySecurityNote} />
            </span>
          </div>
        </div>

        <div
          role="img"
          aria-label={intl.formatMessage(messages.emptyFlowAriaLabel)}
          className="rounded-lg border bg-background p-4 sm:p-5"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <Text tagName="span" size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.emptyDiagramTitle} />
            </Text>
            <span className="rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
              HTTPS
            </span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,0.8fr)_auto_minmax(0,1fr)] items-center gap-2">
            <Box display="grid" spacing="1u">
              <span className="rounded-md bg-muted px-2.5 py-2 text-xs font-medium text-foreground">
                <FormattedMessage {...messages.emptyEventJob} />
              </span>
              <span className="rounded-md bg-muted px-2.5 py-2 text-xs font-medium text-foreground">
                <FormattedMessage {...messages.emptyEventContent} />
              </span>
            </Box>
            <ArrowRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <div className="grid justify-items-center gap-2 rounded-lg bg-primary/10 px-3 py-4 text-center text-primary">
              <ShieldCheckIcon className="size-5" aria-hidden="true" />
              <Text tagName="span" size="xsmall" weight="semibold">
                <FormattedMessage {...messages.emptySignedPost} />
              </Text>
            </div>
            <ArrowRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <div className="grid justify-items-center gap-2 rounded-lg border border-dashed px-3 py-4 text-center text-muted-foreground">
              <BracketsCurlyIcon className="size-5" aria-hidden="true" />
              <Text tagName="span" size="xsmall" weight="semibold" tone="content">
                <FormattedMessage {...messages.emptyYourSystem} />
              </Text>
            </div>
          </div>
        </div>
      </div>

      <ol className="grid gap-5 border-t bg-background/70 px-6 py-5 sm:grid-cols-3 sm:px-8">
        {[
          [messages.emptyStepOne, messages.emptyStepOneDescription],
          [messages.emptyStepTwo, messages.emptyStepTwoDescription],
          [messages.emptyStepThree, messages.emptyStepThreeDescription],
        ].map(([title, description], index) => (
          <li key={title.id} className="flex items-start gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {index + 1}
            </span>
            <Box display="grid" spacing="0.5u">
              <Text tagName="span" size="small" weight="medium" tone="content">
                <FormattedMessage {...title} />
              </Text>
              <span className="text-sm leading-5 text-muted-foreground">
                <FormattedMessage {...description} />
              </span>
            </Box>
          </li>
        ))}
      </ol>
    </section>
  );
}

function EndpointStatusBadge({ endpoint }: { endpoint: WebhookEndpoint }) {
  if (endpoint.enabled) {
    return (
      <Badge variant="success">
        <FormattedMessage {...messages.statusEnabled} />
      </Badge>
    );
  }
  return (
    <Badge variant={endpoint.disabledReason === "too_many_failures" ? "destructive" : "secondary"}>
      <FormattedMessage
        {...(endpoint.disabledReason === "too_many_failures"
          ? messages.statusAutoDisabled
          : messages.statusDisabled)}
      />
    </Badge>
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
  const redeliver = useMutation({
    mutationFn: (deliveryId: string) =>
      client.settings.redeliverWebhookDelivery(organizationSlug, endpointId, deliveryId),
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.redeliverQueued));
      await queryClient.invalidateQueries({
        queryKey: deliveriesQueryKey(organizationSlug, endpointId),
      });
    },
    onError: (error) =>
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed))),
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Text tagName="span" font="mono" size="inherit">
                {delivery.eventType}
              </Text>
              <Badge
                variant={
                  delivery.status === "succeeded"
                    ? "success"
                    : delivery.status === "pending"
                      ? "warning"
                      : "destructive"
                }
              >
                <FormattedMessage {...DELIVERY_STATUS_LABELS[delivery.status]} />
              </Badge>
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
            </div>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

function CreateEndpointDialog({
  open,
  organizationSlug,
  projects,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  organizationSlug: string;
  projects: WebhookProjectOption[];
  onOpenChange: (open: boolean) => void;
  onCreated: (secret: string) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState(ALL_PROJECTS_VALUE);
  const [eventTypes, setEventTypes] = useState<WebhookEventType[]>([]);
  const projectItems = [
    { value: ALL_PROJECTS_VALUE, label: intl.formatMessage(messages.allProjects) },
    ...projects.map((project) => ({ value: project.id, label: project.name })),
  ];

  const reset = () => {
    setUrl("");
    setDescription("");
    setProjectId(ALL_PROJECTS_VALUE);
    setEventTypes([]);
  };

  const createEndpoint = useMutation({
    mutationFn: () =>
      client.settings.createWebhookEndpoint(organizationSlug, {
        url: url.trim(),
        description: description.trim() || null,
        eventTypes,
        projectId: projectId === ALL_PROJECTS_VALUE ? null : projectId,
      }),
    onSuccess: async ({ secret }) => {
      reset();
      await onCreated(secret);
    },
    onError: (error) =>
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed))),
  });

  function handleSubmit(event: React.SyntheticEvent) {
    event.preventDefault();
    if (!url.trim()) return;
    createEndpoint.mutate();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) reset();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.createDialogTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.createDialogDescription} />
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <Field className="gap-2">
            <FieldLabel htmlFor="webhook-url">
              <FormattedMessage {...messages.urlLabel} />
            </FieldLabel>
            <Input
              id="webhook-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/hyperlocalise/webhooks"
            />
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="webhook-description">
              <FormattedMessage {...messages.descriptionLabel} />
            </FieldLabel>
            <Input
              id="webhook-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="webhook-project">
              <FormattedMessage {...messages.projectLabel} />
            </FieldLabel>
            <Select
              value={projectId}
              onValueChange={(value) => {
                if (value) {
                  setProjectId(value);
                }
              }}
            >
              <SelectTrigger id="webhook-project">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {projectItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <EventTypeCheckboxes
            label={messages.eventsLabel}
            types={JOB_CHANGE_EVENT_TYPES}
            selected={eventTypes}
            onChange={setEventTypes}
          />
          <EventTypeCheckboxes
            label={messages.contentEventsLabel}
            hint={messages.contentEventsHint}
            types={CONTENT_CHANGE_EVENT_TYPES}
            selected={eventTypes}
            onChange={setEventTypes}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="submit"
              pending={createEndpoint.isPending}
              pendingLabel={<FormattedMessage {...messages.creating} />}
              disabled={!url.trim()}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.create} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EventTypeCheckboxes({
  label,
  hint,
  types,
  selected,
  onChange,
}: {
  label: MessageDescriptor;
  hint?: MessageDescriptor;
  types: readonly WebhookEventType[];
  selected: WebhookEventType[];
  onChange: (update: (current: WebhookEventType[]) => WebhookEventType[]) => void;
}) {
  return (
    <Box display="grid" spacing="1u">
      <Label>
        <FormattedMessage {...label} />
      </Label>
      {hint ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...hint} />
        </Text>
      ) : null}
      {types.map((eventType) => (
        <Row key={eventType} spacing="1u" alignY="center" width="auto">
          <Checkbox
            id={`webhook-event-${eventType}`}
            checked={selected.includes(eventType)}
            onCheckedChange={(checked) =>
              onChange((current) =>
                checked === true
                  ? [...new Set([...current, eventType])]
                  : current.filter((entry) => entry !== eventType),
              )
            }
          />
          <Label htmlFor={`webhook-event-${eventType}`}>
            <FormattedMessage {...EVENT_LABELS[eventType]} />
          </Label>
        </Row>
      ))}
    </Box>
  );
}

function SecretDialog({
  revealed,
  onClose,
}: {
  revealed: RevealedSecret | null;
  onClose: () => void;
}) {
  const intl = useIntl();
  const secret = revealed?.secret ?? null;
  const [copied, setCopied] = useState(false);

  function handleCopy(value: string) {
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => toast.error(intl.formatMessage(messages.copyFailed)));
  }

  return (
    <Dialog
      open={secret !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.secretDialogTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.secretDialogDescription} />
          </DialogDescription>
        </DialogHeader>
        {revealed?.previousSecretExpiresAt ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.previousSecretValidUntil}
              values={{
                date: intl.formatDate(revealed.previousSecretExpiresAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              }}
            />
          </Text>
        ) : null}
        {secret ? (
          <div className="relative">
            <Input readOnly value={secret} font="mono" className="pe-24" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="absolute top-1/2 end-2 -translate-y-1/2"
              onClick={() => handleCopy(secret)}
            >
              {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
              <FormattedMessage {...(copied ? messages.copied : messages.copy)} />
            </Button>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            <CheckIcon data-icon="inline-start" />
            <FormattedMessage {...messages.done} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
