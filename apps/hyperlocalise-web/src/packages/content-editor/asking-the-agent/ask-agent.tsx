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
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowElbowDownLeftIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { MessageResponse } from "@/packages/ai/chatting-with-ai/message-response";
import { Shimmer } from "@/packages/ai/chatting-with-ai/shimmer";

import { askAgentMessages as messages } from "./ask-agent.messages";
import type { AgentWords } from "./use-agent-words";
import type { PictureAgent } from "./word-changes";

/**
 * Always at the same place under the words of a picture: a line to ask the agent to change them, and
 * what it said. Its new words are in the list above, beside the old ones.
 */
export function AskAgent({
  agent,
  words,
  pickedNumber,
  disabled,
}: {
  agent: PictureAgent;
  words: AgentWords;
  /** The number of the picked text, which "this text" means. */
  pickedNumber: number;
  disabled: boolean;
}) {
  const intl = useIntl();
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const isWorking = isSending || agent.isWorking;
  const canSend = Boolean(question.trim()) && !isWorking && !disabled;
  const changed = words.changes.filter((change) => !change.isOffered).length;

  async function send() {
    if (!canSend) return;
    setIsSending(true);
    try {
      if (await agent.onAsk(question.trim())) setQuestion("");
    } finally {
      setIsSending(false);
    }
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || isComposing(event.nativeEvent)) return;
    event.preventDefault();
    void send();
  }

  return (
    <Box border="top" borderTone="faint" paddingX="2u" paddingY="1.5u" flexSize="fixed">
      <Rows spacing="1u">
        {changed > 1 ? (
          <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap">
            <Text size="small" weight="medium">
              <FormattedMessage {...messages.changed} values={{ count: changed }} />
            </Text>
            <Row spacing="0.5u" width="auto" constrainChildren={false}>
              <Button size="xs" variant="outline" disabled={disabled} onClick={words.keepAll}>
                <FormattedMessage {...messages.keepAll} />
              </Button>
              <Button size="xs" variant="ghost" disabled={disabled} onClick={words.undoAll}>
                <FormattedMessage {...messages.undoAll} />
              </Button>
            </Row>
          </Row>
        ) : null}
        <Row spacing="1u" alignX="spaceBetween" alignY="start">
          <Box role="status" flexSize="fill">
            {isWorking ? (
              <Row spacing="1u" alignY="center">
                <UnicornIcon aria-hidden className="size-4 shrink-0" />
                <Text tagName="div" size="small">
                  <Shimmer>{intl.formatMessage(messages.working)}</Shimmer>
                </Text>
              </Row>
            ) : agent.problem ? (
              <Text size="small" tone="critical">
                {agent.problem}
              </Text>
            ) : agent.answer ? (
              <Row spacing="1u" alignY="start">
                <UnicornIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                <Box flexSize="fill">
                  <ScrollArea maxHeight="small">
                    <Text tagName="div" size="small" lang="">
                      <MessageResponse>{agent.answer}</MessageResponse>
                    </Text>
                  </ScrollArea>
                </Box>
              </Row>
            ) : null}
          </Box>
          {agent.onOpenChat ? (
            <Button size="xs" variant="ghost" onClick={agent.onOpenChat}>
              <FormattedMessage {...messages.openChat} />
            </Button>
          ) : null}
        </Row>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void send();
          }}
        >
          <InputGroup size="compact">
            <InputGroupTextarea
              minHeight="line"
              maxHeight="small"
              dir="auto"
              lang=""
              aria-label={intl.formatMessage(messages.label)}
              placeholder={intl.formatMessage(messages.placeholder, { number: pickedNumber })}
              value={question}
              maxLength={4000}
              disabled={disabled}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="submit"
                size="icon-xs"
                disabled={!canSend}
                aria-label={intl.formatMessage(messages.send)}
              >
                <ArrowElbowDownLeftIcon className="rtl:-scale-x-100" />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
      </Rows>
    </Box>
  );
}
