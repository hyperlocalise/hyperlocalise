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
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { createApiClient } from "@/lib/api-client";
import type {
  McpServerConnectionSummary,
  McpServerRequestErrorCode,
  McpServerTool,
} from "@/lib/mcp-server-connections/types";

import { mcpServerAllowedToolsMessages as messages } from "./mcp-server-allowed-tools.messages";

const api = createApiClient();

const REASONS: Record<McpServerRequestErrorCode, MessageDescriptor> = {
  mcp_server_unreachable: messages.unreachable,
  mcp_server_timeout: messages.timeout,
  mcp_server_sign_in_refused: messages.signInRefused,
  mcp_server_invalid_response: messages.invalidResponse,
};

/** Its message is the API's error code. */
class ToolsLoadError extends Error {}

function loadFailureReason(error: Error): MessageDescriptor {
  return error instanceof ToolsLoadError && error.message in REASONS
    ? REASONS[error.message as McpServerRequestErrorCode]
    : messages.loadFailed;
}

/** Which of a server's tools automations may call. The list comes from the server when opened. */
export function McpServerAllowedTools({
  organizationSlug,
  connection,
  disabled,
  defaultOpen = false,
}: {
  organizationSlug: string;
  connection: McpServerConnectionSummary;
  disabled?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const toolsQuery = useQuery({
    queryKey: ["mcp-server-tools", organizationSlug, connection.id],
    enabled: open && !disabled,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await api.api.orgs[":organizationSlug"]["mcp-server-connections"][
        ":connectionId"
      ].tools.$get(
        { param: { organizationSlug, connectionId: connection.id } },
        { init: { signal } },
      );
      const body = await response.json();
      if (!("mcpServerTools" in body)) {
        throw new ToolsLoadError(body.error);
      }
      return body.mcpServerTools;
    },
  });
  const allowedCount = connection.allowedTools.length;

  return (
    <Collapsible open={open} onOpenChange={setOpen} disabled={disabled}>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <CollapsibleTrigger render={<Button type="button" variant="outline" size="sm" />}>
          <FormattedMessage {...messages.chooseTools} />
        </CollapsibleTrigger>
        <Text size="xsmall" tone={allowedCount === 0 ? "warn" : "subtle"}>
          {allowedCount === 0 ? (
            <FormattedMessage {...messages.noneAllowed} />
          ) : (
            <FormattedMessage {...messages.allowedCount} values={{ count: allowedCount }} />
          )}
        </Text>
      </Row>
      <CollapsibleContent paddingTop="2u">
        {toolsQuery.data ? (
          <ToolChoices
            key={connection.allowedTools.join("\n")}
            organizationSlug={organizationSlug}
            connection={connection}
            tools={toolsQuery.data}
          />
        ) : toolsQuery.isError && !toolsQuery.isFetching ? (
          <Alert intent="destructive" announce="urgent" size="compact">
            <WarningCircleIcon />
            <AlertTitle>
              <FormattedMessage {...messages.loadFailedTitle} />
            </AlertTitle>
            <AlertDescription layout="row">
              <Text tagName="span" size="small" tone="content">
                <FormattedMessage {...loadFailureReason(toolsQuery.error)} />
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void toolsQuery.refetch()}
              >
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <ToolsLoading />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function ToolsLoading() {
  const intl = useIntl();
  return (
    <Box role="status" aria-label={intl.formatMessage(messages.loading)}>
      <Rows spacing="1.5u">
        <Skeleton width="1/2" height={16} />
        <Skeleton width="2/3" height={16} />
        <Skeleton width="1/2" height={16} />
      </Rows>
    </Box>
  );
}

function ToolChoices({
  organizationSlug,
  connection,
  tools,
}: {
  organizationSlug: string;
  connection: McpServerConnectionSummary;
  tools: McpServerTool[];
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  // Tools that the server no longer offers drop out with the next save.
  const [ticked, setTicked] = useState(
    () => new Set(tools.map((tool) => tool.name).filter(isAllowed)),
  );
  const changed =
    ticked.size !== connection.allowedTools.length || [...ticked].some((name) => !isAllowed(name));

  function isAllowed(name: string) {
    return connection.allowedTools.includes(name);
  }

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (allowedTools: string[]) => {
      const response = await api.api.orgs[":organizationSlug"]["mcp-server-connections"][
        ":connectionId"
      ].$patch({
        param: { organizationSlug, connectionId: connection.id },
        json: { allowedTools },
      });
      if (!response.ok) {
        throw new Error("save_failed");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["mcp-server-connections", organizationSlug],
      });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: () => {
      failure.show(intl.formatMessage(messages.saveFailed));
    },
  });

  if (tools.length === 0 && connection.allowedTools.length === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noTools} />
      </Text>
    );
  }

  return (
    <Rows spacing="2u">
      <FieldSet density="compact">
        <FieldLegend variant="label">
          <FormattedMessage {...messages.legend} />
        </FieldLegend>
        <FieldDescription>
          <FormattedMessage {...(tools.length === 0 ? messages.noTools : messages.hint)} />
        </FieldDescription>
        <ScrollArea maxHeight="large">
          <Rows spacing="1.5u">
            {tools.map((tool) => (
              <Field key={tool.name} orientation="horizontal">
                <Checkbox
                  align="text"
                  checked={ticked.has(tool.name)}
                  disabled={saveMutation.isPending}
                  onCheckedChange={(checked) =>
                    setTicked((current) => {
                      const next = new Set(current);
                      if (checked === true) next.add(tool.name);
                      else next.delete(tool.name);
                      return next;
                    })
                  }
                />
                <FieldContent>
                  <FieldLabel>{tool.title ?? tool.name}</FieldLabel>
                  {tool.description ? (
                    <FieldDescription>{tool.description}</FieldDescription>
                  ) : null}
                </FieldContent>
              </Field>
            ))}
          </Rows>
        </ScrollArea>
      </FieldSet>
      <Row spacing="0" alignX="end">
        <Button
          type="button"
          size="sm"
          disabled={!changed || saveMutation.isPending}
          done={done.labelAt()}
          onClick={() => saveMutation.mutate([...ticked])}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      </Row>
      {failure.notice}
    </Rows>
  );
}
