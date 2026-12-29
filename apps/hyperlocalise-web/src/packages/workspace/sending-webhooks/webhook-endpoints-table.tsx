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
import type { ReactNode } from "react";
import {
  ClockCounterClockwiseIcon,
  KeyIcon,
  PaperPlaneRightIcon,
  PowerIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import {
  ListTable,
  RowDetailsButton,
  type GroupedTableColumn,
} from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { RowMenuButton } from "@/components/ui/row-menu";
import { RowName, RowProblem } from "@/components/ui/row-name";
import { StatusBadge, statusSortValue, type StatusKind } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { WEBHOOK_EVENTS } from "./webhook-events";
import type { WebhookEndpoint } from "./webhooks";
import { webhooksPageContentMessages as messages } from "./webhooks.messages";

const stoppedByFailures = ({ enabled, disabledReason }: WebhookEndpoint) =>
  !enabled && disabledReason === "too_many_failures";

const endpointStatus = (endpoint: WebhookEndpoint): StatusKind =>
  endpoint.enabled ? "done" : stoppedByFailures(endpoint) ? "failed" : "stopped";

/** The changes it hears about. An endpoint without a list gets every change of a job. */
function eventNames({ eventTypes }: WebhookEndpoint, intl: IntlShape) {
  return eventTypes.length === 0
    ? [intl.formatMessage(messages.allEvents)]
    : eventTypes.map((eventType) => intl.formatMessage(WEBHOOK_EVENTS[eventType].label));
}

/** Each address in a row that opens to what was sent to it. Its menu has everything else. */
export function WebhookEndpointsTable({
  endpoints,
  projectNameById,
  openId,
  onOpenChange,
  renderDeliveries,
  markAt,
  isRemoved,
  failureAt,
  isBusy,
  onSendTest,
  onTurnOn,
  onTurnOff,
  onRotateSecret,
  onDelete,
}: {
  endpoints: readonly WebhookEndpoint[];
  projectNameById: ReadonlyMap<string, string>;
  /** The endpoint whose deliveries show. */
  openId: string | null;
  onOpenChange: (endpointId: string | null) => void;
  renderDeliveries: (endpoint: WebhookEndpoint) => ReactNode;
  /** What just happened to an endpoint, beside its address. */
  markAt: (endpointId: string) => ReactNode;
  /** Deleted, and on its way out of the list. */
  isRemoved: (endpointId: string) => boolean;
  /** What went wrong with an endpoint, under its row. */
  failureAt: (endpointId: string) => ReactNode;
  /** A test or a change is on its way. */
  isBusy: boolean;
  onSendTest: (endpointId: string) => void;
  onTurnOn: (endpointId: string) => void;
  onTurnOff: (endpointId: string) => void;
  onRotateSecret: (endpointId: string) => void;
  onDelete: (endpointId: string) => void;
}) {
  const intl = useIntl();
  const table = useTableLayout("webhook-endpoints");
  const toggle = ({ id }: WebhookEndpoint) => {
    if (!isRemoved(id)) onOpenChange(openId === id ? null : id);
  };

  const columns: GroupedTableColumn<WebhookEndpoint>[] = [
    {
      id: "endpoint",
      label: intl.formatMessage(messages.columnEndpoint),
      primary: true,
      sortValue: ({ url }) => url,
      cell: (endpoint) => (
        <RowName
          leading={
            <RowDetailsButton
              open={openId === endpoint.id}
              label={intl.formatMessage(messages.deliveriesOf, { url: endpoint.url })}
              onToggle={isRemoved(endpoint.id) ? undefined : () => toggle(endpoint)}
            />
          }
          name={<bdi dir="ltr">{endpoint.url}</bdi>}
          fullName={endpoint.url}
          mark={markAt(endpoint.id)}
          detail={endpointDetail(endpoint, intl)}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "narrow",
      sortValue: (endpoint) => statusSortValue(endpointStatus(endpoint)),
      cell: (endpoint) => (
        <StatusBadge status={endpointStatus(endpoint)}>
          <FormattedMessage
            {...(endpoint.enabled ? messages.statusEnabled : messages.statusDisabled)}
          />
        </StatusBadge>
      ),
    },
    {
      id: "project",
      label: intl.formatMessage(messages.projectLabel),
      width: "compact",
      sortValue: ({ projectId }) => projectId && (projectNameById.get(projectId) ?? projectId),
      cell: ({ projectId }) => (
        <Row tagName="span" spacing="0.5u" alignY="center" constrainChildren={false}>
          <ProjectsIcon className="size-4 shrink-0" aria-hidden />
          <Text tagName="span" size="inherit" tone="inherit" lineClamp={1}>
            {projectId ? (
              (projectNameById.get(projectId) ?? projectId)
            ) : (
              <FormattedMessage {...messages.allProjects} />
            )}
          </Text>
        </Row>
      ),
    },
    {
      id: "events",
      label: intl.formatMessage(messages.columnEvents),
      width: "text",
      minRem: 9,
      cell: (endpoint) => {
        const names = intl.formatList(eventNames(endpoint, intl), { type: "unit" });
        return (
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <Text tagName="span" display="block" lineClamp={1} size="inherit" tone="inherit" />
              }
            >
              {names}
            </TooltipTrigger>
            <TooltipContent>{names}</TooltipContent>
          </Tooltip>
        );
      },
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      width: "icon",
      align: "end",
      cell: () => <RowMenuButton />,
    },
  ];

  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(messages.sectionAriaLabel)}
        columns={columns}
        table={table}
        things="endpoints"
        rows={endpoints}
        getRowId={({ id }) => id}
        onRowClick={toggle}
        rowFailure={({ id }) => failureAt(id)}
        rowMenu={(endpoint) =>
          isRemoved(endpoint.id)
            ? null
            : {
                label: intl.formatMessage(messages.actionsFor, { url: endpoint.url }),
                items: (
                  <>
                    <DropdownMenuItem onSelect={() => toggle(endpoint)}>
                      <ClockCounterClockwiseIcon />
                      <FormattedMessage
                        {...(openId === endpoint.id
                          ? messages.hideDeliveries
                          : messages.showDeliveries)}
                      />
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!endpoint.enabled || isBusy}
                      onSelect={() => onSendTest(endpoint.id)}
                    >
                      <PaperPlaneRightIcon />
                      <FormattedMessage {...messages.sendTest} />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={isBusy}
                      onSelect={() => (endpoint.enabled ? onTurnOff : onTurnOn)(endpoint.id)}
                    >
                      <PowerIcon />
                      <FormattedMessage
                        {...(endpoint.enabled ? messages.disableEndpoint : messages.enableEndpoint)}
                      />
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onRotateSecret(endpoint.id)}>
                      <KeyIcon />
                      <FormattedMessage {...messages.rotateSecret} />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => onDelete(endpoint.id)}>
                      <TrashIcon />
                      <FormattedMessage {...messages.deleteEndpoint} />
                    </DropdownMenuItem>
                  </>
                ),
              }
        }
        details={{
          isOpen: ({ id }) => openId === id,
          render: (endpoint) => (isRemoved(endpoint.id) ? null : renderDeliveries(endpoint)),
        }}
      />
    </Rows>
  );
}

/** Why it stopped, or else what it is for and how long its old secret still works. */
function endpointDetail(endpoint: WebhookEndpoint, intl: IntlShape) {
  if (stoppedByFailures(endpoint)) {
    return (
      <RowProblem>
        <FormattedMessage {...messages.statusAutoDisabled} />
      </RowProblem>
    );
  }
  const { description, previousSecretExpiresAt } = endpoint;
  return [
    description,
    previousSecretExpiresAt &&
      intl.formatMessage(messages.previousSecretActive, {
        date: formatTimestamp(previousSecretExpiresAt, intl),
      }),
  ]
    .filter(Boolean)
    .join(" · ");
}
