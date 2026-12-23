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
import { CodeIcon, FileIcon, MapPinIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownContent } from "@/packages/editing-markdown/markdown-content";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";
import { AgentProgress } from "@/components/ui/agent-progress";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { OPERATION_PROGRESS_SLOW_MS } from "@/components/ui/operation-progress";
import {
  StatusPanelGroup,
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelRow,
} from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorAgentContextMessages as messages } from "./content-editor-agent-context.messages";
import { ContentEditorExpandableContent } from "./content-editor-show-more-fade";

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

/** What the agent wrote about the string, and where in the code it found it. */
function AgentAnswer({ intelligence }: { intelligence: AgentContextIntelligence }) {
  const intl = useIntl();
  const { agentContext, intent, locationBreadcrumb, componentName, filePath } = intelligence;
  const places = [
    { icon: MapPinIcon, label: messages.location, value: locationBreadcrumb },
    { icon: CodeIcon, label: messages.component, value: componentName },
    { icon: FileIcon, label: messages.file, value: filePath },
  ].filter(({ value }) => Boolean(value));

  return (
    <>
      {agentContext?.trim() ? (
        <ContentEditorExpandableContent>
          <Rows spacing="1u">
            <MarkdownContent
              value={agentContext}
              contentClassName="min-h-[1.25rem] px-0 py-0 text-sm leading-relaxed text-foreground"
              ariaLabel={intl.formatMessage(
                contentEditorIntelligencePanelMessages.agentContextAria,
              )}
            />
            {intent ? (
              <MarkdownContent
                value={intent}
                contentClassName="min-h-[1rem] px-0 py-0 text-xs leading-relaxed text-muted-foreground"
                ariaLabel={intl.formatMessage(
                  contentEditorIntelligencePanelMessages.translationIntentAria,
                )}
              />
            ) : null}
          </Rows>
        </ContentEditorExpandableContent>
      ) : null}
      {places.length > 0 ? (
        <StatusPanelProperties labelWidth="narrow">
          {places.map(({ icon, label, value }) => (
            <StatusPanelProperty key={label.id} icon={icon} label={<FormattedMessage {...label} />}>
              <Tooltip whenTruncated>
                <TooltipTrigger render={<Text tagName="span" size="inherit" />}>
                  {value}
                </TooltipTrigger>
                <TooltipContent>{value}</TooltipContent>
              </Tooltip>
            </StatusPanelProperty>
          ))}
        </StatusPanelProperties>
      ) : null}
    </>
  );
}

/**
 * Where an agent stands on finding how the string is used in the connected repository, and what
 * it found. An answer stays readable while a new search runs or after one fails.
 */
export function ContentEditorAgentContext({
  intelligence,
  isLookingUp = false,
  error,
  action,
}: {
  intelligence: AgentContextIntelligence;
  isLookingUp?: boolean;
  /** Why the last search failed. */
  error?: string;
  /** Starts the search. Left out where another part of the panel holds the button. */
  action?: ReactNode;
}) {
  const intl = useIntl();
  const rootRef = useRef<HTMLDivElement>(null);
  // The button leaves while the search runs. If it had focus, focus waits here instead of being lost.
  const wasLookingUpRef = useRef(isLookingUp);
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

  let row: ReactNode;
  if (isLookingUp) {
    row = (
      <StatusPanelRow
        status="working"
        label={<FormattedMessage {...messages.searching} />}
        detail={<AgentProgress value={null} aria-label={intl.formatMessage(messages.searching)} />}
      />
    );
  } else if (error !== undefined) {
    row = (
      <StatusPanelRow
        status="failed"
        label={<FormattedMessage {...messages.failed} />}
        detail={action}
      />
    );
  } else if (hasAnswer) {
    row = (
      <StatusPanelRow
        status="finished"
        label={<FormattedMessage {...messages.searched} />}
        detail={action}
      />
    );
  } else if (intelligence.agentContext === undefined) {
    row = (
      <StatusPanelRow
        status="waiting"
        label={<FormattedMessage {...messages.notSearched} />}
        detail={action}
      />
    );
  } else {
    row = (
      <StatusPanelRow
        status="stopped"
        label={<FormattedMessage {...messages.nothingFound} />}
        detail={action}
      />
    );
  }

  return (
    <Rows ref={rootRef} tabIndex={-1} spacing="1u">
      <Box aria-live="polite">
        <StatusPanelGroup
          title={intl.formatMessage(contentEditorIntelligencePanelMessages.agentContextTitle)}
          titleTagName="h4"
        >
          {row}
        </StatusPanelGroup>
      </Box>
      {isLookingUp ? <SlowSearchHint /> : null}
      {!isLookingUp && error ? (
        <Text size="small" lineHeight="relaxed" tone="subtle">
          {error}
        </Text>
      ) : null}
      {hasAnswer ? <AgentAnswer intelligence={intelligence} /> : null}
    </Rows>
  );
}
