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
import { CaretDownIcon, CheckIcon, WarningIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { AgentPulse } from "@/packages/ai/chatting-with-ai/agent-pulse";
import { Shimmer } from "@/packages/ai/chatting-with-ai/shimmer";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";
import type { AssistantCall, AssistantMode } from "./assistant-conversation";

const ROW_CLASS = "flex items-center gap-1.5 text-xs text-muted-foreground";

/**
 * What the person changed on the page themselves before sending a message: one quiet line above
 * the message, which opens to list the changes. The assistant is told the same, so the line also
 * explains why its next reply may redo or leave out something an earlier reply described.
 */
export function OwnEdits({
  edits,
  mode,
}: {
  /** In words. */
  edits: string[];
  mode: AssistantMode;
}) {
  const onWorkflow = mode === "visual_workflow";
  if (edits.length === 0) {
    return null;
  }
  return (
    <Box display="flex" flexDirection="column" alignItems="end">
      <Collapsible>
        <Box display="flex" justifyContent="end">
          <CollapsibleTrigger variant="text" size="xsmall">
            <Text tagName="span" size="inherit">
              <FormattedMessage
                {...(onWorkflow ? messages.pageEditsCountWorkflow : messages.pageEditsCount)}
                values={{ count: edits.length }}
              />
            </Text>
            <CaretDownIcon className="size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180" />
          </CollapsibleTrigger>
        </Box>
        <CollapsibleContent>
          <ul className="mt-1.5 flex flex-col gap-1 border-e-2 border-border pe-3 text-end text-xs leading-5 text-muted-foreground">
            {edits.map((edit, index) => (
              <Box tagName="li" key={index}>
                {edit}
              </Box>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  );
}

function Row({ icon, children, role }: { icon?: ReactNode; children: ReactNode; role?: "status" }) {
  return (
    <p className={ROW_CLASS} role={role}>
      {icon}
      {children}
    </p>
  );
}

/**
 * One call of the setup tool inside a reply: a line saying how it went, which opens to list what
 * the call changed on the page and what it left out. A call with nothing to list is a plain line.
 */
export function AssistantCallLine({ call, mode }: { call: AssistantCall; mode: AssistantMode }) {
  const intl = useIntl();
  // The page's words for what the tool touched: the setup form or the workflow on the canvas.
  const onWorkflow = mode === "visual_workflow";

  if (call.state === "running") {
    return (
      <Row icon={<AgentPulse />} role="status">
        <Shimmer as="span">
          {intl.formatMessage(onWorkflow ? messages.toolUpdatingWorkflow : messages.toolUpdating)}
        </Shimmer>
      </Row>
    );
  }
  if (call.state === "failed") {
    return (
      <Row icon={<WarningIcon className="size-3.5 shrink-0" />}>
        <FormattedMessage {...(onWorkflow ? messages.toolFailedWorkflow : messages.toolFailed)} />
      </Row>
    );
  }
  if (call.changes === null) {
    return (
      <Row icon={<CheckIcon className="size-3.5 shrink-0" />}>
        <FormattedMessage {...(onWorkflow ? messages.toolUpdatedWorkflow : messages.toolUpdated)} />
      </Row>
    );
  }

  const made = call.changes.filter((change) => !change.leftOut).length;
  const title =
    made > 0 ? (
      <FormattedMessage
        {...(onWorkflow ? messages.toolUpdatedWorkflowCount : messages.toolUpdatedCount)}
        values={{ count: made }}
      />
    ) : (
      <FormattedMessage
        {...(onWorkflow ? messages.toolNoChangesWorkflow : messages.toolNoChanges)}
      />
    );
  if (call.changes.length === 0) {
    return <Row>{title}</Row>;
  }

  return (
    <Collapsible>
      <CollapsibleTrigger variant="text" size="xsmall">
        {made > 0 ? <CheckIcon className="size-3.5 shrink-0" /> : null}
        <Text tagName="span" size="inherit">
          {title}
        </Text>
        <CaretDownIcon className="size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 flex flex-col gap-1 border-s-2 border-border ps-3 text-xs leading-5 text-muted-foreground">
          {call.changes.map((change, index) => (
            <li key={index} className={change.leftOut ? "text-foreground" : ""}>
              {change.text}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
