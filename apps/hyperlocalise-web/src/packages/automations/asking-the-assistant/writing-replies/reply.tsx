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
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { TypographyMuted } from "@/components/ui/typography";
import { AgentPulse } from "@/packages/ai/chatting-with-ai/agent-pulse";
import { MessageResponse } from "@/packages/ai/chatting-with-ai/message-response";
import { Shimmer } from "@/packages/ai/chatting-with-ai/shimmer";

import { askingTheAssistantMessages as messages } from "../asking-the-assistant.messages";
import { AssistantCallLine } from "../assistant-changes";
import {
  readableReplyParts,
  type AssistantMode,
  type AssistantReplyPart,
} from "../assistant-conversation";
import { useFieldReferencePills } from "./use-field-reference-pills";

/** One reply of the assistant: its words, and a line for each call that changed the page. */
export function Reply({
  parts,
  pending = false,
  mode,
  referenceLabel,
}: {
  parts: readonly AssistantReplyPart[];
  /** It is still being written. */
  pending?: boolean;
  mode: AssistantMode;
  referenceLabel: ((reference: string) => string | null) | null;
}) {
  const intl = useIntl();
  const onWorkflow = mode === "visual_workflow";
  const pills = useFieldReferencePills(referenceLabel);
  const blocks = readableReplyParts(parts);
  const last = blocks.at(-1);
  // A call that is still running says so itself; a second spinner under it would say it twice.
  const showWorking = pending && !(last?.kind === "call" && last.call.state === "running");
  // The page, not the reply's own words, says whether the setup was touched. A reply with a call
  // says so on the call's line; a finished reply with none says so here.
  const madeNoCall = !pending && !blocks.some((block) => block.kind === "call");
  return (
    <div className="flex flex-col gap-2 text-sm leading-6">
      {blocks.map((block, index) =>
        block.kind === "text" ? (
          // List markers sit outside their text, so lists are indented to keep them in the panel.
          // A line that leads into a list, such as a "Skills used:" label, sits close to it.
          <MessageResponse
            key={index}
            className="[&_ol]:ps-5 [&_ul]:ps-5 [&>p:has(+ol)]:mb-1.5 [&>p:has(+ul)]:mb-1.5"
            components={pills.components}
            isAnimating={pending && index === blocks.length - 1}
          >
            {pills.prepare(block.text)}
          </MessageResponse>
        ) : (
          <AssistantCallLine key={index} call={block.call} mode={mode} />
        ),
      )}
      {showWorking ? (
        <TypographyMuted size="xsmall" role="status">
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <AgentPulse />
            <Shimmer as="span">{intl.formatMessage(messages.working)}</Shimmer>
          </Row>
        </TypographyMuted>
      ) : null}
      {madeNoCall ? (
        <TypographyMuted size="xsmall">
          <FormattedMessage
            {...(onWorkflow ? messages.toolNoChangesWorkflow : messages.toolNoChanges)}
          />
        </TypographyMuted>
      ) : null}
    </div>
  );
}
