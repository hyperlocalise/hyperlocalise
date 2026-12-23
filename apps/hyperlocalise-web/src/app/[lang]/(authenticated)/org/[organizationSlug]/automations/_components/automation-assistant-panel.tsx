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
import { Shimmer } from "@/packages/chatting-with-ai/shimmer";
import { ArrowCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { UIMessage } from "ai";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import type { Components } from "@pierre/words/react";

import { MessageResponse } from "@/packages/chatting-with-ai/message-response";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Rows } from "@/components/ui/layout/rows";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AgentPulse } from "@/packages/chatting-with-ai/agent-pulse";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyMuted } from "@/components/ui/typography";
import {
  readAutomationAssistantPageEdits,
  summarizeAutomationAssistantCall,
  type AutomationAssistantCallSummary,
} from "@/lib/agents/automation-assistant-editors";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import { cn } from "@/lib/primitives/cn";

import { ShortcutHintAnchor } from "./automation-shortcut-hint";
import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import {
  AutomationAssistantPageEdits,
  AutomationAssistantToolCall,
} from "./automation-assistant-tool-call";
import { automationAssistantMessages as messages } from "./automation-assistant.messages";
import {
  useAutomationAssistant,
  type AutomationAssistantFailure,
} from "./automation-assistant-provider";
import { useAutomationAssistantShortcut } from "./use-automation-power-shortcuts";

const FAILURE_MESSAGES = {
  turn_in_progress: messages.turnInProgress,
  out_of_date: messages.sessionOutOfDate,
  ai_credit_exhausted: aiCreditExhaustedMessages.exhausted,
  failed: messages.errorGeneric,
} satisfies Record<AutomationAssistantFailure["reason"], unknown>;

type Block =
  | { kind: "text"; text: string }
  | { kind: "tool"; summary: AutomationAssistantCallSummary };

/** Text and tool parts of a reply, in order, with everything else left out. */
function toBlocks(parts: UIMessage["parts"]): Block[] {
  const blocks: Block[] = [];
  for (const part of parts) {
    if (part.type === "text") {
      const last = blocks.at(-1);
      if (last?.kind === "text") {
        last.text += part.text;
      } else {
        blocks.push({ kind: "text", text: part.text });
      }
      continue;
    }
    const summary = summarizeAutomationAssistantCall(part);
    if (summary) {
      blocks.push({ kind: "tool", summary });
    }
  }
  // The text after the last call says what was done. Text before a call announced it, which the
  // instructions forbid and which can promise what the call then refused, or narrated a call
  // that was tried again; once the reply has text after its last call, that text is left out.
  const lastCall = blocks.findLastIndex((block) => block.kind === "tool");
  const answered = blocks
    .slice(lastCall + 1)
    .some((block) => block.kind === "text" && block.text.trim() !== "");
  return lastCall >= 0 && answered
    ? blocks.filter((block, index) => block.kind === "tool" || index > lastCall)
    : blocks;
}

const FIELD_REFERENCE = /`?(\{\{[^{}]*\}\})`?/g;
const WHOLE_REFERENCE = /^\{\{[^{}]*\}\}$/;
const FIELD_PILL_CLASS =
  "inline-flex h-5.5 items-center rounded-md border border-primary-border bg-primary-muted px-1.5 align-baseline text-xs font-medium text-primary";

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

function decodeHtml(html: string): string {
  return html.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => HTML_ENTITIES[entity] ?? entity);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Reply text and how to draw it on a page that reads fields as `{{ }}` references: each reference
 * becomes a pill with the step's title and the field, as a setting shows it, whether the model
 * wrote it bare or as code.
 */
function useFieldReferencePills(referenceLabel: ((reference: string) => string | null) | null): {
  prepare: (text: string) => string;
  components: Components | undefined;
} {
  return useMemo(() => {
    if (!referenceLabel) {
      return { prepare: (text: string) => text, components: undefined };
    }
    return {
      prepare: (text: string) => text.replace(FIELD_REFERENCE, "`$1`"),
      components: {
        // Hooks take and return HTML, so the reference is read from the escaped code element.
        inlineCode: (html) => {
          const text = decodeHtml(html.replace(/^<code[^>]*>|<\/code>$/g, "")).trim();
          const label = WHOLE_REFERENCE.test(text) ? referenceLabel(text) : null;
          return label
            ? `<span data-slot="field-pill" class="${FIELD_PILL_CLASS}">${escapeHtml(label)}</span>`
            : html;
        },
      },
    };
  }, [referenceLabel]);
}

function Reply({ parts, pending }: { parts: UIMessage["parts"]; pending: boolean }) {
  const intl = useIntl();
  const assistant = useAutomationAssistant();
  const onWorkflow = assistant?.mode === "visual_workflow";
  const pills = useFieldReferencePills(assistant?.referenceLabel ?? null);
  const blocks = toBlocks(parts);
  const last = blocks.at(-1);
  // A call that is still running says so itself; a second spinner under it would say it twice.
  const showWorking = pending && !(last?.kind === "tool" && last.summary.state === "running");
  // The page, not the reply's own words, says whether the setup was touched. A reply with a call
  // says so on the call's line; a finished reply with none says so here.
  const madeNoCall = !pending && !blocks.some((block) => block.kind === "tool");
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
          <AutomationAssistantToolCall key={index} summary={block.summary} />
        ),
      )}
      {showWorking ? (
        <TypographyMuted size="xsmall" role="status" className="flex items-center gap-1.5">
          <AgentPulse />
          <Shimmer as="span">{intl.formatMessage(messages.working)}</Shimmer>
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

/** How far from the bottom the person can be and still be following the reply. */
const STICK_TO_BOTTOM_PX = 48;

export function streamingReplySize(parts: UIMessage["parts"] | undefined): number {
  if (!parts) {
    return 0;
  }
  return parts.reduce((size, part) => {
    if (part.type === "text") {
      return size + part.text.length;
    }
    return size + 1;
  }, 0);
}

export function isScrolledToBottom(
  list: Pick<HTMLElement, "clientHeight" | "scrollHeight" | "scrollTop">,
) {
  return list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_TO_BOTTOM_PX;
}

/** The assistant's conversation for this page: its messages, the reply as it streams, a box to write in. */
export function AutomationAssistantPanel({ className }: { className?: string }) {
  const intl = useIntl();
  const assistant = useAutomationAssistant();
  const aiFeatures = useAiFeaturesAccess();
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const messageCount = assistant?.messages.length ?? 0;
  const streamingSize = streamingReplySize(assistant?.streaming?.parts);

  const working = assistant?.working ?? false;

  // Only the panel's own list moves; scrolling an element into view would move the page too.
  // Streamed words grow inside one text part, so we follow the reply's size, not its part count.
  // Leave the list where it is if the person has scrolled back to read earlier messages.
  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) {
      return;
    }

    const onScroll = () => {
      stickToBottomRef.current = isScrolledToBottom(list);
    };
    list.addEventListener("scroll", onScroll, { passive: true });

    const follow = () => {
      if (stickToBottomRef.current) {
        list.scrollTop = list.scrollHeight;
      }
    };
    follow();

    if (typeof ResizeObserver === "undefined") {
      return () => list.removeEventListener("scroll", onScroll);
    }
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", onScroll);
    };
  }, [messageCount, streamingSize, working]);

  if (!assistant) {
    return null;
  }

  return (
    <section
      aria-label={intl.formatMessage(messages.title)}
      className={cn(
        "flex h-full min-h-0 flex-col rounded-xl border border-border bg-background",
        className,
      )}
    >
      <Box
        tagName="header"
        display="flex"
        alignY="center"
        spacing="1u"
        border="bottom"
        paddingY="1u"
        paddingStart="2.5u"
        paddingEnd="1.5u"
      >
        <UnicornIcon className="size-4 shrink-0" />
        <Column alignY="center">
          <Text lineClamp={1} size="small" weight="medium">
            <FormattedMessage {...messages.title} />
          </Text>
          {assistant.automationName.trim() ? (
            <TypographyMuted size="xsmall" className="truncate">
              {assistant.automationName}
            </TypographyMuted>
          ) : null}
        </Column>
        {assistant.session ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={assistant.working}
            onClick={assistant.startOver}
          >
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...messages.startOver} />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={intl.formatMessage(messages.close)}
          onClick={() => assistant.setOpen(false)}
        >
          <XIcon />
        </Button>
      </Box>
      <Box
        ref={listRef}
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        overflow="scrollY"
        paddingX="2.5u"
        paddingY="2u"
      >
        <Rows ref={contentRef} spacing="2.5u">
          {/* A saved conversation is not known to be empty until it has loaded. */}
          {assistant.messages.length === 0 && assistant.status === "loading" ? (
            <Spinner tone="subtle" />
          ) : null}
          {assistant.messages.length === 0 && assistant.status === "idle" ? (
            <TypographyMuted size="small">
              <FormattedMessage
                {...(assistant.mode === "visual_workflow"
                  ? messages.emptyWorkflow
                  : messages.empty)}
              />
            </TypographyMuted>
          ) : null}
          {assistant.messages.map((message) =>
            message.senderType === "user" ? (
              <Rows key={message.id} spacing="0.75u" alignX="end">
                <AutomationAssistantPageEdits
                  edits={readAutomationAssistantPageEdits(message.parts)}
                />
                <div className="max-w-[85%] rounded-2xl bg-primary-solid px-4 py-2.5 text-sm leading-6 text-primary-foreground whitespace-pre-wrap">
                  {message.text}
                </div>
                {assistant.failure?.messageId === message.id ? (
                  <p role="alert" className="max-w-[85%] text-end text-xs text-destructive">
                    <FormattedMessage {...FAILURE_MESSAGES[assistant.failure.reason]} />
                  </p>
                ) : null}
              </Rows>
            ) : (
              <Reply
                key={message.id}
                parts={message.parts ?? [{ type: "text", text: message.text }]}
                pending={false}
              />
            ),
          )}
          {assistant.streaming ? (
            <Reply parts={assistant.streaming.parts} pending />
          ) : assistant.working ? (
            <Reply parts={[]} pending />
          ) : null}
          {/* Counted by the page from what it applied, so it is there only while it is true. */}
          {assistant.appliedCallCount > 0 && !assistant.working ? (
            <TypographyMuted size="xsmall" className="border-t border-border pt-3">
              <FormattedMessage
                {...(assistant.mode === "create"
                  ? messages.changesOnPageCreate
                  : assistant.mode === "visual_workflow"
                    ? messages.changesOnCanvas
                    : messages.changesOnPageSave)}
              />
            </TypographyMuted>
          ) : null}
        </Rows>
      </Box>
      <Box
        tagName="footer"
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="top"
        padding="1.5u"
      >
        <AutomationAssistantPrompt
          aiFeaturesStatus={aiFeatures.status}
          onSubmitPrompt={assistant.send}
          organizationSlug={assistant.organizationSlug}
          pending={assistant.status !== "idle"}
          label={intl.formatMessage(messages.composerLabel)}
          placeholder={intl.formatMessage(
            assistant.mode === "visual_workflow"
              ? messages.composerPlaceholderWorkflow
              : messages.composerPlaceholder,
          )}
          submitLabel={intl.formatMessage(messages.composerSend)}
          compact
        />
      </Box>
    </section>
  );
}

/**
 * Opens and closes the assistant from the form. Outlined in the primary colour with a faint glow,
 * so that the one control for a whole conversation is not missed among the section labels and
 * still does not pass for the page's main action. Renders nothing where the assistant is not
 * offered.
 */
export function AutomationAssistantOpenButton() {
  const assistant = useAutomationAssistant();
  useAutomationAssistantShortcut(Boolean(assistant));
  if (!assistant) {
    return null;
  }
  return (
    <ShortcutHintAnchor shortcut="assistant">
      <Button
        type="button"
        variant="outline"
        size="xs"
        aria-pressed={assistant.open}
        className="border-primary/60 bg-background text-primary ring-3 ring-primary/15 hover:bg-primary-muted hover:text-primary aria-pressed:bg-primary-muted"
        onClick={() => assistant.setOpen(!assistant.open)}
      >
        <UnicornIcon />
        <FormattedMessage {...messages.openButton} />
      </Button>
    </ShortcutHintAnchor>
  );
}

/**
 * What an automation page gives its shell when the assistant is offered: the page fills the
 * app's content area edge to edge and does not scroll, so the form and the panel can each be a
 * pane of their own. It undoes the content area's padding, which the form's pane puts back.
 */
export const AUTOMATION_ASSISTANT_PAGE_CLASS =
  "-mx-4 -my-4 w-auto min-h-0 flex-1 gap-0 overflow-hidden sm:-mx-6 lg:-mx-8";

/** Below this much room the form would be too narrow beside the panel, so the panel is a sheet. */
const FORM_SIDE_BY_SIDE_MIN_WIDTH_PX = 960;

/**
 * The assistant attached to the right edge of the row it is placed in, at full height while it
 * is open. Where the row has less room than `minRowWidth`, the panel is a sheet from the right
 * edge instead. Renders nothing where the assistant is not offered.
 */
export function AutomationAssistantSidePanel({ minRowWidth }: { minRowWidth: number }) {
  const intl = useIntl();
  const assistant = useAutomationAssistant();
  // Always in the row, so the row can be measured whether or not the panel is shown.
  const markerRef = useRef<HTMLSpanElement>(null);
  // Decided from the room the row really has, which the sidebar changes, not from the window.
  const [roomBeside, setRoomBeside] = useState(true);

  useLayoutEffect(() => {
    const row = markerRef.current?.parentElement;
    if (!row) {
      return;
    }
    // A width of nothing means no layout has happened, as in a test; the default stands.
    const measure = () => {
      if (row.clientWidth > 0) {
        setRoomBeside(row.clientWidth >= minRowWidth);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [minRowWidth]);

  const inSheet = !roomBeside;
  return (
    <>
      <span ref={markerRef} hidden />
      {assistant?.open && !inSheet ? (
        <aside className="w-[380px] shrink-0 border-s border-border">
          <AutomationAssistantPanel className="rounded-none border-0" />
        </aside>
      ) : null}
      {assistant && inSheet ? (
        <Sheet open={assistant.open} onOpenChange={assistant.setOpen}>
          {/* The panel has its own close button. */}
          <SheetContent showCloseButton={false} size="md">
            <SheetTitle visuallyHidden>{intl.formatMessage(messages.title)}</SheetTitle>
            <Box display="flex" flexDirection="column" flexSize="grow" minHeight="0" padding="1u">
              <AutomationAssistantPanel className="flex-1 border-0" />
            </Box>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
}

/**
 * Lays an automation page out as two panes: the form, which scrolls by itself, and the assistant
 * attached to the right edge at full height while it is open. Where the page has no room for
 * both, the panel is a sheet from the right edge. The page must carry
 * `AUTOMATION_ASSISTANT_PAGE_CLASS`.
 */
export function AutomationAssistantLayout({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" minHeight="0" flexSize="grow">
      <Box
        minWidth="0"
        flexSize="grow"
        overflow="scrollY"
        paddingX={{ base: "2u", small: "3u", large: "4u" }}
        paddingY="2u"
      >
        <Box display="flex" maxWidth="wide" flexDirection="column" spacing="2u">
          {children}
        </Box>
      </Box>
      <AutomationAssistantSidePanel minRowWidth={FORM_SIDE_BY_SIDE_MIN_WIDTH_PX} />
    </Box>
  );
}
