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
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BrowserIcon,
  type Icon,
  InfoIcon,
  TranslateIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { MarkdownContent } from "@/packages/editing-markdown/markdown-content";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";
import { AgentProgress } from "@/components/ui/agent-progress";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OPERATION_PROGRESS_SLOW_MS } from "@/components/ui/operation-progress";
import { StatusPanelGroup, StatusPanelRow } from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { contentEditorAgentContextMessages as messages } from "./content-editor-agent-context.messages";
import { useDetailsHeadingTag } from "./content-editor-details-sections";
import { ContentEditorExpandableContent } from "./content-editor-show-more-fade";
import type { AgentContextAnswer } from "./split-agent-context";

type AgentContextIntelligence = Pick<
  ContentEditorSegmentIntelligence,
  "agentContext" | "intent" | "locationBreadcrumb" | "componentName" | "filePath"
>;

/** The search is one request with nothing to count, so it says what people can do meanwhile. */
function SlowSearchHint() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), OPERATION_PROGRESS_SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSlow ? (
    <Text size="xsmall" tone="subtlest">
      <FormattedMessage {...messages.searchingHint} />
    </Text>
  ) : null;
}

/** An answer that has no advice to put first, as the agent wrote it. */
function WholeAnswer({
  agentContext,
  intent,
}: Pick<AgentContextIntelligence, "agentContext" | "intent">) {
  const intl = useIntl();
  return agentContext?.trim() ? (
    <>
      <ContentEditorExpandableContent>
        <MarkdownContent
          value={agentContext}
          contentClassName="wrap-anywhere px-0 py-0 text-sm leading-relaxed text-foreground"
          ariaLabel={intl.formatMessage(contentEditorIntelligencePanelMessages.agentContextAria)}
        />
      </ContentEditorExpandableContent>
      <TranslationIntent intent={intent} />
    </>
  ) : null;
}

function TranslationIntent({ intent }: Pick<AgentContextIntelligence, "intent">) {
  const intl = useIntl();
  return intent ? (
    <MarkdownContent
      value={intent}
      contentClassName="px-0 py-0 text-sm leading-relaxed text-muted-foreground"
      ariaLabel={intl.formatMessage(contentEditorIntelligencePanelMessages.translationIntentAria)}
    />
  ) : null;
}

/** One part of the answer, in full: a translator should not have to open anything to read it. */
function AnswerPart({
  icon: PartIcon,
  label,
  value,
}: {
  icon: Icon;
  label: MessageDescriptor;
  value?: string;
}) {
  return value ? (
    <Box tagName="li" paddingBottom="1u">
      <Row spacing="1u" alignY="start">
        <PartIcon aria-hidden className="mt-0.75 size-3.5 shrink-0 text-subtle-foreground" />
        <Box minWidth="0" flexSize="grow">
          <Text size="small" weight="medium">
            <FormattedMessage {...label} />
          </Text>
          <MarkdownContent
            value={value}
            contentClassName="wrap-anywhere px-0 py-0 text-sm leading-relaxed text-foreground"
          />
        </Box>
      </Row>
    </Box>
  ) : null;
}

/**
 * Where an agent stands on finding how the string is used in the connected repository, and what
 * it found, all in full with the advice first. An answer stays readable while a
 * new search runs or after one fails.
 */
export function ContentEditorAgentContext({
  intelligence,
  isLookingUp = false,
  error,
  action,
  answer = null,
}: {
  intelligence: AgentContextIntelligence;
  /** The answer in parts, from `splitAgentContext`. Null shows it whole. */
  answer?: AgentContextAnswer | null;
  isLookingUp?: boolean;
  /** Why the last search failed. */
  error?: string;
  /** Starts the search. Left out where another part of the panel holds the button. */
  action?: ReactNode;
}) {
  const intl = useIntl();
  const headingTag = useDetailsHeadingTag();
  const rootRef = useRef<HTMLDivElement>(null);
  // The button leaves while the search runs. If it had focus, focus waits here instead of being lost.
  const wasLookingUpRef = useRef(isLookingUp);
  // The rows move when the first answer arrives, so the news comes from a place that stays.
  const [announcement, setAnnouncement] = useState<MessageDescriptor | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    const started = isLookingUp && !wasLookingUpRef.current;
    wasLookingUpRef.current = isLookingUp;
    if (started && root && root.ownerDocument.activeElement === root.ownerDocument.body) {
      root.focus({ preventScroll: true });
    }
  }, [isLookingUp]);

  const hasAnswer = Boolean(
    intelligence.agentContext?.trim() ||
    intelligence.locationBreadcrumb ||
    intelligence.componentName ||
    intelligence.filePath,
  );

  const status = isLookingUp
    ? messages.searching
    : error !== undefined
      ? messages.failed
      : hasAnswer
        ? messages.searched
        : intelligence.agentContext === undefined
          ? messages.notSearched
          : messages.nothingFound;
  const [lastStatus, setLastStatus] = useState(status);
  if (status !== lastStatus) {
    setLastStatus(status);
    setAnnouncement(status);
  }

  let row: ReactNode;
  if (isLookingUp) {
    row = (
      <StatusPanelRow
        status="working"
        label={<FormattedMessage {...status} />}
        detail={<AgentProgress value={null} aria-label={intl.formatMessage(messages.searching)} />}
      />
    );
  } else if (error !== undefined) {
    row = (
      <Box tagName="li" background="critical" borderRadius="medium" padding="1u">
        <Row spacing="1u" alignY="start">
          <WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          <Rows spacing="0.25u">
            <Text size="small" weight="medium" tone="critical">
              <FormattedMessage {...status} />
            </Text>
            <Text size="small" lineHeight="relaxed" tone="content" breakBehavior="anywhere">
              {error}
            </Text>
          </Rows>
          {action}
        </Row>
      </Box>
    );
  } else if (hasAnswer) {
    row = (
      <StatusPanelRow status="finished" label={<FormattedMessage {...status} />} detail={action} />
    );
  } else if (intelligence.agentContext === undefined) {
    row = (
      <StatusPanelRow status="waiting" label={<FormattedMessage {...status} />} detail={action} />
    );
  } else {
    row = (
      <StatusPanelRow status="stopped" label={<FormattedMessage {...status} />} detail={action} />
    );
  }

  const news = (
    <VisuallyHidden role="status">
      {announcement ? <FormattedMessage {...announcement} /> : null}
    </VisuallyHidden>
  );
  const reason = isLookingUp ? <SlowSearchHint /> : null;

  return (
    <Rows ref={rootRef} tabIndex={-1} spacing="1u">
      <StatusPanelGroup
        title={intl.formatMessage(contentEditorIntelligencePanelMessages.agentContextTitle)}
        titleTagName={headingTag}
        titleStrong
      >
        {answer ? (
          <>
            <AnswerPart
              icon={TranslateIcon}
              label={messages.guidanceTitle}
              value={answer.guidance}
            />
            <AnswerPart icon={InfoIcon} label={messages.whatItIs} value={answer.what} />
            <AnswerPart icon={BrowserIcon} label={messages.whereItShows} value={answer.where} />
          </>
        ) : null}
        {row}
      </StatusPanelGroup>
      {reason}
      {answer ? (
        <TranslationIntent intent={intelligence.intent} />
      ) : (
        <WholeAnswer agentContext={intelligence.agentContext} intent={intelligence.intent} />
      )}
      {news}
    </Rows>
  );
}
