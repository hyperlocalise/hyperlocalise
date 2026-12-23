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
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { IssueStatusIcon } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-status-icon";

import type { MarkdownMentionSuggestion } from "./markdown-editor-mention-types";
import { markdownEditorFloatingHost } from "./markdown-editor-floating-host";
import { useMarkdownSuggestionHighlight } from "./use-markdown-suggestion-highlight";

const MENTION_SKELETON_ROW_COUNT = 5;

export type MarkdownMentionListHandle = {
  onKeyDown: (event: globalThis.KeyboardEvent) => boolean;
};

type MarkdownMentionListProps = {
  items: MarkdownMentionSuggestion[];
  loading?: boolean;
  emptyLabel: string;
  usersSectionLabel: string;
  issuesSectionLabel: string;
  agentLabel: string;
  command: (item: MarkdownMentionSuggestion) => void;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function MentionListSkeleton() {
  return (
    <Box display="grid" spacing="0.5u" padding="0.25u" aria-busy="true" aria-live="polite">
      {Array.from({ length: MENTION_SKELETON_ROW_COUNT }, (_, index) => (
        <Box
          key={index}
          display="flex"
          alignY="center"
          spacing="1.25u"
          borderRadius="medium"
          paddingX="1u"
          paddingY="0.75u"
        >
          <Skeleton shape="round" size={6} fixed />
          <Skeleton shape="tile" height={4} grow />
          {index > 2 ? <Skeleton shape="tile" height={4} width={14} fixed /> : null}
        </Box>
      ))}
    </Box>
  );
}

export const MarkdownMentionList = forwardRef<MarkdownMentionListHandle, MarkdownMentionListProps>(
  function MarkdownMentionList(
    {
      items,
      loading = false,
      emptyLabel,
      usersSectionLabel,
      issuesSectionLabel,
      agentLabel,
      command,
    },
    ref,
  ) {
    const { listRef, selectedIndex, setSelectedIndex, moveSelection } =
      useMarkdownSuggestionHighlight(items);
    const users = useMemo(() => items.filter((item) => item.kind !== "issue"), [items]);
    const issues = useMemo(() => items.filter((item) => item.kind === "issue"), [items]);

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
              <Avatar size="sm" className="size-6">
                {item.avatarUrl ? <AvatarImage src={item.avatarUrl} alt="" /> : null}
                <AvatarFallback className="text-2xs">{initials(item.displayName)}</AvatarFallback>
              </Avatar>
              <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                <span className="block truncate font-medium leading-5">{item.displayName}</span>
                {item.displayName.trim() !== item.email ? (
                  <Text tagName="span" display="block" lineClamp={1} size="xsmall" tone="subtle">
                    {item.email}
                  </Text>
                ) : null}
              </Text>
              {item.isAgent ? (
                <Badge variant="secondary" size="sm">
                  {agentLabel}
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
                {agentLabel}
              </Badge>
            </>
          ) : (
            <>
              <span className="flex size-6 shrink-0 items-center justify-center">
                <IssueStatusIcon status={item.status} className="size-3.5" />
              </span>
              <Text tagName="span" flexSize="fixed" font="mono" size="xsmall" tone="subtle">
                {item.displayKey}
              </Text>
              <span className="min-w-0 flex-1 truncate leading-5">{item.title}</span>
            </>
          )}
        </button>
      );
    }

    let runningIndex = 0;

    return (
      <ScrollArea
        overscroll="contain"
        tabStop={false}
        className="max-h-80 w-80 rounded-xl border border-border bg-popover text-popover-foreground shadow-floating"
      >
        <Box ref={listRef} padding="0.75u" role="listbox" data-markdown-mention-menu="">
          {loading ? (
            <MentionListSkeleton />
          ) : items.length === 0 ? (
            <p className="px-2.5 py-2 text-sm text-muted-foreground">{emptyLabel}</p>
          ) : (
            <>
              {users.length > 0 ? (
                <div className="mb-1">
                  <p className="px-2 py-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                    {usersSectionLabel}
                  </p>
                  {users.map((item) => {
                    const index = runningIndex;
                    runningIndex += 1;
                    return renderItem(item, index);
                  })}
                </div>
              ) : null}
              {issues.length > 0 ? (
                <div>
                  <p className="px-2 py-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                    {issuesSectionLabel}
                  </p>
                  {issues.map((item) => {
                    const index = runningIndex;
                    runningIndex += 1;
                    return renderItem(item, index);
                  })}
                </div>
              ) : null}
            </>
          )}
        </Box>
      </ScrollArea>
    );
  },
);

export function createMarkdownMentionSuggestionRender(
  getLabels: () => {
    emptyLabel: string;
    usersSectionLabel: string;
    issuesSectionLabel: string;
    agentLabel: string;
  },
) {
  let root: Root | null = null;
  let listHandle: MarkdownMentionListHandle | null = null;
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
    const labels = getLabels();
    root.render(
      <MarkdownMentionList
        ref={(instance) => {
          listHandle = instance;
        }}
        items={props.items}
        loading={props.loading}
        emptyLabel={labels.emptyLabel}
        usersSectionLabel={labels.usersSectionLabel}
        issuesSectionLabel={labels.issuesSectionLabel}
        agentLabel={labels.agentLabel}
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
      markdownEditorFloatingHost(props.editor).append(element);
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
