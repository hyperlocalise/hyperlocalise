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
import { forwardRef, useImperativeHandle, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { IntlShape } from "react-intl";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";

import { TeamsIcon } from "@/components/ui/app-icons";
import { IconTile } from "@/components/ui/icon-tile";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

import type { MarkdownMentionSuggestion } from "../mention-links";
import { floatingHost } from "../suggesting/floating-host";
import { useSuggestionHighlight } from "../suggesting/use-suggestion-highlight";
import { mentioningMessages } from "./mentioning.messages";

const MENTION_SKELETON_ROW_COUNT = 5;

export type MentionListHandle = {
  onKeyDown: (event: globalThis.KeyboardEvent) => boolean;
};

export type MentionListLabels = {
  /** What screen readers call the list. */
  name: string;
  empty: string;
  users: string;
  groups: string;
  issues: string;
  /** Badge on people who are agents. */
  agent: string;
};

export function getMentionListLabels(intl: IntlShape): MentionListLabels {
  return {
    name: intl.formatMessage(mentioningMessages.mentionListName),
    empty: intl.formatMessage(mentioningMessages.mentionEmpty),
    users: intl.formatMessage(mentioningMessages.mentionUsersSection),
    groups: intl.formatMessage(mentioningMessages.mentionGroupsSection),
    issues: intl.formatMessage(mentioningMessages.mentionIssuesSection),
    agent: intl.formatMessage(mentioningMessages.mentionAgent),
  };
}

type MentionListProps = {
  items: MarkdownMentionSuggestion[];
  loading?: boolean;
  labels: MentionListLabels;
  command: (item: MarkdownMentionSuggestion) => void;
};

function MentionListSkeleton() {
  return (
    <Box display="grid" spacing="0.5u" padding="0.25u" aria-busy="true" aria-live="polite">
      {Array.from({ length: MENTION_SKELETON_ROW_COUNT }, (_, index) => (
        <Box
          key={index}
          display="flex"
          alignY="center"
          spacing="1u"
          borderRadius="medium"
          paddingX="1u"
          paddingY="0.5u"
        >
          <Skeleton shape="round" size={6} fixed />
          <Skeleton shape="tile" height={4} grow />
          {index > 2 ? <Skeleton shape="tile" height={4} width={14} fixed /> : null}
        </Box>
      ))}
    </Box>
  );
}

export const MentionList = forwardRef<MentionListHandle, MentionListProps>(function MentionList(
  { items, loading = false, labels, command },
  ref,
) {
  const { listRef, selectedIndex, setSelectedIndex, moveSelection } = useSuggestionHighlight(items);
  // In the order of the items, so that the arrow keys follow the list.
  const sections = useMemo(
    () =>
      [
        {
          label: labels.users,
          items: items.filter((item) => item.kind === "user" || item.kind === "agent"),
        },
        { label: labels.groups, items: items.filter((item) => item.kind === "group") },
        { label: labels.issues, items: items.filter((item) => item.kind === "issue") },
      ].filter((section) => section.items.length > 0),
    [items, labels.groups, labels.issues, labels.users],
  );

  useImperativeHandle(ref, () => ({
    onKeyDown: (event: globalThis.KeyboardEvent) => {
      if (loading || items.length === 0) {
        if (
          event.key === "ArrowUp" ||
          event.key === "ArrowDown" ||
          event.key === "Enter" ||
          event.key === "Tab"
        ) {
          event.preventDefault();
          return true;
        }
        return false;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveSelection(-1);
        return true;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveSelection(1);
        return true;
      }

      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const item = items[selectedIndex];
        if (item) {
          command(item);
        }
        return true;
      }

      return false;
    },
  }));

  function renderItem(item: MarkdownMentionSuggestion, index: number) {
    return (
      <button
        key={item.id}
        type="button"
        role="option"
        aria-selected={index === selectedIndex}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm transition-colors",
          index === selectedIndex
            ? "bg-muted text-foreground"
            : "text-foreground hover:bg-accent-muted",
        )}
        // Not onMouseEnter: it also fires when the arrow keys scroll a row under a still pointer.
        onMouseMove={() => setSelectedIndex(index)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => command(item)}
      >
        {item.kind === "user" ? (
          <>
            <PersonAvatar userId={item.userId} name={item.displayName} avatarUrl={item.avatarUrl} />
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              <Text tagName="span" display="block" lineClamp={1} size="inherit" weight="medium">
                {item.displayName}
              </Text>
              {item.displayName.trim() !== item.email ? (
                <Text tagName="span" display="block" lineClamp={1} size="xsmall" tone="subtle">
                  {item.email}
                </Text>
              ) : null}
            </Text>
            {item.isAgent ? (
              <Badge variant="secondary" size="sm">
                {labels.agent}
              </Badge>
            ) : null}
          </>
        ) : item.kind === "agent" ? (
          <>
            <AgentAvatar />
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              <Text
                tagName="span"
                display="block"
                lineClamp={1}
                size="inherit"
                weight="medium"
                tone="content"
              >
                {item.displayName}
              </Text>
              <Text tagName="span" display="block" lineClamp={1} size="xsmall" tone="subtle">
                {item.description}
              </Text>
            </Text>
            <Badge variant="secondary" size="sm">
              {labels.agent}
            </Badge>
          </>
        ) : item.kind === "group" ? (
          <>
            <IconTile size="xs" shape="circle">
              <TeamsIcon />
            </IconTile>
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              <Text tagName="span" display="block" lineClamp={1} size="inherit" weight="medium">
                {item.displayName}
              </Text>
              <Text tagName="span" display="block" lineClamp={1} size="xsmall" tone="subtle">
                {item.description}
              </Text>
            </Text>
          </>
        ) : (
          <>
            <span className="flex size-6 shrink-0 items-center justify-center">{item.icon}</span>
            <Text tagName="span" flexSize="fixed" font="mono" size="xsmall" tone="subtle">
              {item.displayKey}
            </Text>
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              {item.title}
            </Text>
          </>
        )}
      </button>
    );
  }

  let runningIndex = 0;

  return (
    <ScrollArea overscroll="contain" tabStop={false} frame="popover" maxHeight="large">
      <Box
        ref={listRef}
        padding="1u"
        role="listbox"
        aria-label={labels.name}
        data-markdown-mention-menu=""
      >
        {loading ? (
          <MentionListSkeleton />
        ) : items.length === 0 ? (
          <Box tagName="p" paddingX="1.5u" paddingY="1u" textSize="small" textTone="subtle">
            {labels.empty}
          </Box>
        ) : (
          <>
            {sections.map((section, sectionIndex) => (
              <Box
                key={section.label}
                paddingBottom={sectionIndex < sections.length - 1 ? "0.5u" : undefined}
              >
                <Box paddingX="1u" paddingY="0.5u">
                  <Text size="xxsmall" weight="medium" capitalization="label" tone="subtle">
                    {section.label}
                  </Text>
                </Box>
                {section.items.map((item) => {
                  const index = runningIndex;
                  runningIndex += 1;
                  return renderItem(item, index);
                })}
              </Box>
            ))}
          </>
        )}
      </Box>
    </ScrollArea>
  );
});

export function createMarkdownMentionSuggestionRender(getLabels: () => MentionListLabels) {
  let root: Root | null = null;
  let listHandle: MentionListHandle | null = null;
  let unmountFloating: (() => void) | null = null;
  let popupElement: HTMLElement | null = null;

  const renderList = (props: {
    items: MarkdownMentionSuggestion[];
    loading: boolean;
    command: (item: MarkdownMentionSuggestion) => void;
  }) => {
    if (!root) {
      return;
    }
    root.render(
      <MentionList
        ref={(instance) => {
          listHandle = instance;
        }}
        items={props.items}
        loading={props.loading}
        labels={getLabels()}
        command={props.command}
      />,
    );
  };

  return () => ({
    onStart: (props: SuggestionProps<MarkdownMentionSuggestion, MarkdownMentionSuggestion>) => {
      const element = document.createElement("div");
      element.dataset.markdownMentionMenu = "true";
      element.style.zIndex = "var(--layer-popover)";
      popupElement = element;
      root = createRoot(element);
      renderList({
        items: props.items,
        loading: props.loading,
        command: (item) => props.command(item),
      });
      floatingHost(props.editor).append(element);
      unmountFloating = props.mount(element);
    },
    onUpdate: (props: SuggestionProps<MarkdownMentionSuggestion, MarkdownMentionSuggestion>) => {
      renderList({
        items: props.items,
        loading: props.loading,
        command: (item) => props.command(item),
      });
    },
    onKeyDown: (props: SuggestionKeyDownProps) => {
      if (props.event.key === "Escape") {
        return true;
      }
      return listHandle?.onKeyDown(props.event) ?? false;
    },
    onExit: () => {
      unmountFloating?.();
      unmountFloating = null;
      const activeRoot = root;
      const activeElement = popupElement;
      root = null;
      popupElement = null;
      listHandle = null;
      queueMicrotask(() => {
        activeRoot?.unmount();
        activeElement?.remove();
      });
    },
  });
}
