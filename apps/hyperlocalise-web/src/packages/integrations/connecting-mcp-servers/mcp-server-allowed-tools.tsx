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

import { useState } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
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
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";

import { mcpServerAllowedToolsMessages as messages } from "./mcp-server-allowed-tools.messages";

/** A tool as the server describes it. All text is the server's own. */
export type McpServerTool = { name: string; title: string | null; description: string | null };

const REASONS = {
  mcp_server_unreachable: messages.unreachable,
  mcp_server_timeout: messages.timeout,
  mcp_server_sign_in_refused: messages.signInRefused,
  mcp_server_invalid_response: messages.invalidResponse,
} satisfies Record<string, MessageDescriptor>;

/** `other` when it isn't known what went wrong. */
export type McpServerToolsFailure = keyof typeof REASONS | "other";

export function isMcpServerToolsFailure(code: string): code is keyof typeof REASONS {
  return Object.hasOwn(REASONS, code);
}

/** Which of a server's tools automations may call. The list comes from the server when opened. */
export function McpServerAllowedTools({
  allowedTools,
  tools,
  failure,
  open,
  disabled,
  onOpenChange,
  onRetry,
  onSave,
}: {
  /** The names of the tools that people ticked. */
  allowedTools: readonly string[];
  /** Undefined until the server answered. */
  tools: readonly McpServerTool[] | undefined;
  /** Why the server's tools did not load. */
  failure: McpServerToolsFailure | null;
  open: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRetry: () => void;
  /** Rejects when it did not work. */
  onSave: (allowedTools: string[]) => Promise<void>;
}) {
  const allowedCount = allowedTools.length;

  return (
    <Collapsible open={open} onOpenChange={onOpenChange} disabled={disabled}>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <EditOnly>
          <CollapsibleTrigger render={<Button type="button" variant="outline" size="sm" />}>
            <FormattedMessage {...messages.chooseTools} />
          </CollapsibleTrigger>
        </EditOnly>
        <Text size="xsmall" tone={allowedCount === 0 ? "warn" : "subtle"}>
          {allowedCount === 0 ? (
            <FormattedMessage {...messages.noneAllowed} />
          ) : (
            <FormattedMessage {...messages.allowedCount} values={{ count: allowedCount }} />
          )}
        </Text>
      </Row>
      <CollapsibleContent paddingTop="2u">
        {tools ? (
          <ToolChoices
            key={allowedTools.join("\n")}
            allowedTools={allowedTools}
            tools={tools}
            onSave={onSave}
          />
        ) : failure ? (
          <Alert intent="destructive" announce="urgent" size="compact">
            <WarningCircleIcon />
            <AlertTitle>
              <FormattedMessage {...messages.loadFailedTitle} />
            </AlertTitle>
            <AlertDescription layout="row">
              <Text tagName="span" size="small" tone="content">
                <FormattedMessage
                  {...(failure === "other" ? messages.loadFailed : REASONS[failure])}
                />
              </Text>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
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
  allowedTools,
  tools,
  onSave,
}: {
  allowedTools: readonly string[];
  tools: readonly McpServerTool[];
  onSave: (allowedTools: string[]) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  // Tools that the server no longer offers drop out with the next save.
  const [ticked, setTicked] = useState(
    () => new Set(tools.map((tool) => tool.name).filter(isAllowed)),
  );
  const changed =
    ticked.size !== allowedTools.length || [...ticked].some((name) => !isAllowed(name));

  function isAllowed(name: string) {
    return allowedTools.includes(name);
  }

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: () => failure.show(intl.formatMessage(messages.saveFailed)),
  });

  if (tools.length === 0 && allowedTools.length === 0) {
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
                  disabled={save.isPending}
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
          disabled={!changed || save.isPending}
          done={done.labelAt()}
          onClick={() => save.start([...ticked])}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      </Row>
      {failure.notice}
    </Rows>
  );
}
