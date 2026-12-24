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
import { Box } from "@/components/ui/layout/box";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { AgentPulse } from "./agent-pulse";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";

import { agentTodoProgressMessages } from "./agent-todo-progress.messages";

/** One step of the plan an agent shares while it works. */
export type AgentTodoItem = {
  id: string;
  content: string;
  status: "todo" | "in-progress" | "completed";
};

const TODO_STATUSES = new Set<AgentTodoItem["status"]>(["todo", "in-progress", "completed"]);

function isAgentTodoItem(value: unknown): value is AgentTodoItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.content === "string" &&
    typeof item.status === "string" &&
    TODO_STATUSES.has(item.status as AgentTodoItem["status"])
  );
}

export function getAgentTodoItems(value: unknown): AgentTodoItem[] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const todos = (value as Record<string, unknown>).todos;
  if (!Array.isArray(todos) || todos.length === 0 || !todos.every(isAgentTodoItem)) {
    return null;
  }

  return todos;
}

function TodoStatusIcon({ status }: { status: AgentTodoItem["status"] }) {
  if (status === "completed") {
    return <CheckCircleIcon className="size-4 text-success" />;
  }
  if (status === "in-progress") {
    return (
      <span className="size-4">
        <AgentPulse />
      </span>
    );
  }
  return <CircleIcon className="size-4 text-subtle-foreground" />;
}

/**
 * The plan an agent works through, step by step. For one number that says how far an agent is, use
 * `AgentProgress`.
 */
export function AgentTodoProgress({ items }: { items: AgentTodoItem[] }) {
  return (
    <Box paddingBottom="1.5u">
      <Box
        tagName="section"
        aria-live="polite"
        aria-relevant="text"
        role="status"
        display="flex"
        flexDirection="column"
        spacing="1u"
        borderRadius="medium"
        border="standard"
        background="faint"
        padding="1.5u"
      >
        <Text weight="medium" size="small" tone="content">
          <FormattedMessage {...agentTodoProgressMessages.title} />
        </Text>
        <List spacing="0.75u">
          {items.map((item) => (
            <Row
              tagName="li"
              spacing="1u"
              alignY="start"
              textSize="small"
              width="auto"
              key={item.id}
            >
              <Box tagName="span" aria-hidden="true" flexSize="fixed" paddingTop="0.25u">
                <TodoStatusIcon status={item.status} />
              </Box>
              <span
                className={cn(
                  "text-foreground",
                  item.status === "completed" && "text-muted-foreground line-through",
                )}
              >
                {item.content}
              </span>
            </Row>
          ))}
        </List>
      </Box>
    </Box>
  );
}
