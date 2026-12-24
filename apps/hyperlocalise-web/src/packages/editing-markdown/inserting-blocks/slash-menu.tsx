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
import { Text } from "@/components/ui/typography";
import { Fragment, createElement, forwardRef, useImperativeHandle } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";

import { useIsMac } from "@/hooks/use-is-mac";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/primitives/cn";

import { formatMarkdownSlashShortcut, type MarkdownSlashCommandItem } from "../slash-menu-items";
import { floatingHost } from "../suggesting/floating-host";
import { useSuggestionHighlight } from "../suggesting/use-suggestion-highlight";

export type SlashMenuHandle = {
  onKeyDown: (event: globalThis.KeyboardEvent) => boolean;
};

type SlashMenuProps = {
  items: MarkdownSlashCommandItem[];
  /** What screen readers call the list. */
  name: string;
  emptyLabel: string;
  command: (item: MarkdownSlashCommandItem) => void;
};

export const SlashMenu = forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenu(
  { items, name, emptyLabel, command },
  ref,
) {
  const isMac = useIsMac();
  const { listRef, selectedIndex, setSelectedIndex, moveSelection } = useSuggestionHighlight(items);

  useImperativeHandle(ref, () => ({
    onKeyDown: (event: globalThis.KeyboardEvent) => {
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

      if (event.key === "Enter") {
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

  return (
    <ScrollArea overscroll="contain" tabStop={false} frame="popover" maxHeight="large">
      <Box ref={listRef} padding="0.75u" role="listbox" aria-label={name}>
        {items.length === 0 ? (
          <Box tagName="p" paddingX="1.25u" paddingY="1u" textSize="small" textTone="subtle">
            {emptyLabel}
          </Box>
        ) : (
          items.map((item, index) => {
            const shortcutLabel = item.shortcut
              ? formatMarkdownSlashShortcut(isMac, item.shortcut)
              : null;
            const groupHeading =
              item.group && item.group !== items[index - 1]?.group ? item.group : null;

            return (
              <Fragment key={item.id}>
                {groupHeading ? (
                  <p
                    role="presentation"
                    className="px-2 pt-2 pb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase first:pt-0.5"
                  >
                    {groupHeading}
                  </p>
                ) : null}
                <button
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
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border-faint bg-background text-muted-foreground">
                    {createElement(item.icon, { className: "size-3.5" })}
                  </span>
                  <Text
                    tagName="span"
                    minWidth="0"
                    flexSize="grow"
                    lineClamp={1}
                    size="inherit"
                    weight="medium"
                  >
                    {item.title}
                  </Text>
                  {shortcutLabel ? (
                    <Text tagName="span" flexSize="fixed" font="mono" size="xxsmall" tone="subtle">
                      {shortcutLabel}
                    </Text>
                  ) : null}
                </button>
              </Fragment>
            );
          })
        )}
      </Box>
    </ScrollArea>
  );
});

export function createMarkdownSlashCommandSuggestionRender(
  getLabels: () => { name: string; emptyLabel: string },
) {
  let root: Root | null = null;
  let listHandle: SlashMenuHandle | null = null;
  let unmountFloating: (() => void) | null = null;
  let popupElement: HTMLElement | null = null;

  const renderList = (props: {
    items: MarkdownSlashCommandItem[];
    command: (item: MarkdownSlashCommandItem) => void;
  }) => {
    if (!root) {
      return;
    }

    root.render(
      <SlashMenu
        ref={(instance) => {
          listHandle = instance;
        }}
        items={props.items}
        {...getLabels()}
        command={props.command}
      />,
    );
  };

  return () => ({
    onStart: (props: SuggestionProps<MarkdownSlashCommandItem, MarkdownSlashCommandItem>) => {
      const element = document.createElement("div");
      element.dataset.markdownSlashMenu = "true";
      element.style.zIndex = "var(--layer-popover)";
      popupElement = element;
      root = createRoot(element);
      renderList({
        items: props.items,
        command: (item) => props.command(item),
      });
      floatingHost(props.editor).append(element);
      unmountFloating = props.mount(element);
    },
    onUpdate: (props: SuggestionProps<MarkdownSlashCommandItem, MarkdownSlashCommandItem>) => {
      renderList({
        items: props.items,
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
      // Defer unmount so TipTap can finish the current transaction.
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
