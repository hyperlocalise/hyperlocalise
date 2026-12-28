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
import { isComposing } from "@ui-sdk/core";
import { matchesShortcut } from "@ui-sdk/core/shortcuts";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPage,
  createCommandController,
} from "@ui-sdk/react/command";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { CheckIcon, MagnifyingGlassIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BackIcon, NextIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

import { useCommandMenu } from "./command-menu-context";
import { commandMenuMessages as messages } from "./command-menu.messages";
import {
  COMMAND_MENU_RECENT_SECTION_ID,
  type CommandMenuCommand,
  type CommandMenuStore,
  type CommandMenuVisibleCommand,
} from "./command-menu-store";

export const COMMAND_MENU_SHORTCUT = "mod+k";
const COMMAND_MENU_NEW_TAB_SHORTCUT = "mod+enter";

type CommandMenuProps = {
  /** Goes to a command's `href`. */
  onNavigate: (href: string) => void;
  /** The address a command's link points at, such as with the locale added. */
  resolveHref?: (href: string) => string;
  placeholder?: string;
  /** Pass null where the page already uses the shortcut. */
  shortcut?: string | null;
};

/**
 * Search and commands in one dialog. Commands come from the sections that features register with
 * `useCommandMenuSection`. It has no open, close or highlight animation on purpose: people open it
 * from the keyboard many times a day, and any motion makes it feel slower.
 */
export const CommandMenu = observer(function CommandMenu({
  onNavigate,
  resolveHref = (href) => href,
  placeholder,
  shortcut = COMMAND_MENU_SHORTCUT,
}: CommandMenuProps) {
  const intl = useIntl();
  const store = useCommandMenu();
  const anchorRef = useRef<HTMLSpanElement>(null);
  useCommandMenuShortcut(store, shortcut, anchorRef);

  return (
    <>
      {/* Marks where the menu sits in the page, to tell when another modal covers it. */}
      <span ref={anchorRef} hidden />
      <Dialog
        open={store.isOpen}
        onOpenChange={(open) => (open ? store.open() : store.close())}
        onOpenChangeComplete={(open) => {
          if (!open) store.finishClose();
        }}
      >
        <DialogBackdrop className="fixed inset-0 bg-overlay" />
        <DialogContent
          initialFocus="input"
          className="fixed inset-x-0 top-4 bottom-auto mx-auto my-0 flex max-h-[min(28rem,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-2xl bg-popover/95 p-0 text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-none backdrop-blur-xl sm:top-[14vh] sm:max-h-[min(28rem,72vh)]"
        >
          <DialogTitle className="sr-only">
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <CommandMenuBody
            store={store}
            placeholder={placeholder ?? intl.formatMessage(messages.placeholder)}
            onNavigate={onNavigate}
            resolveHref={resolveHref}
          />
        </DialogContent>
      </Dialog>
    </>
  );
});

function useCommandMenuShortcut(
  store: CommandMenuStore,
  shortcut: string | null,
  anchorRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!shortcut) {
      return;
    }
    // Capture, so closing the menu never reaches a page shortcut on the same keys.
    function closeOnShortcut(event: KeyboardEvent) {
      if (shortcut && store.isOpen && matchesShortcut(event, shortcut)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) store.close();
      }
    }
    // Bubble on the window runs last, so a page that handled the keys keeps them.
    function openOnShortcut(event: KeyboardEvent) {
      if (!shortcut || event.defaultPrevented || !matchesShortcut(event, shortcut)) {
        return;
      }
      event.preventDefault();
      // Behind another modal the menu would be inert, so it stays closed.
      const isCovered = anchorRef.current?.closest('[inert], [aria-hidden="true"]');
      if (!event.repeat && !isCovered) {
        store.open();
      }
    }
    window.addEventListener("keydown", closeOnShortcut, { capture: true });
    window.addEventListener("keydown", openOnShortcut);
    return () => {
      window.removeEventListener("keydown", closeOnShortcut, { capture: true });
      window.removeEventListener("keydown", openOnShortcut);
    };
  }, [anchorRef, shortcut, store]);
}

const CommandMenuBody = observer(function CommandMenuBody({
  store,
  placeholder,
  onNavigate,
  resolveHref,
}: {
  store: CommandMenuStore;
  placeholder: string;
  onNavigate: (href: string) => void;
  resolveHref: (href: string) => string;
}) {
  const intl = useIntl();
  const [controller] = useState(() => createCommandController());
  const page = store.currentPage;
  const sections = store.visibleSections;
  const matcher = useMemo(() => wordsMatcher(store.trimmedQuery), [store.trimmedQuery]);
  const label = page?.placeholder ?? page?.title ?? placeholder;

  /** Opens the highlighted link in a new tab, as a click with the same keys does. */
  function openInNewTab(event: ReactKeyboardEvent<HTMLInputElement>) {
    const command = store.highlightedCommand;
    if (isComposing(event)) return;
    if (!matchesShortcut(event.nativeEvent, COMMAND_MENU_NEW_TAB_SHORTCUT)) return;
    event.preventDefault();
    if (event.repeat || !command || !("href" in command)) return;
    store.rememberCommand(command.id);
    window.open(resolveHref(command.href), "_blank", "noopener");
    store.close();
  }

  function retry() {
    store.retry();
    // The button goes away, and typing should carry on in the field.
    controller.focus();
  }

  function select(command: CommandMenuCommand, event: Event) {
    if ("opens" in command) {
      return;
    }
    if ("href" in command) {
      if (isModifiedClick(event)) {
        return;
      }
      event.preventDefault();
      store.rememberCommand(command.id);
      store.closeThen(() => onNavigate(command.href));
      return;
    }
    store.rememberCommand(command.id);
    if (command.keepOpen) {
      return command.run();
    }
    store.closeThen(command.run);
  }

  return (
    <Command
      className="flex min-h-0 flex-1 flex-col"
      controller={controller}
      // The store ranks commands across sections, so the list keeps its order.
      filter={false}
      query={store.query}
      onQueryChange={(query) => store.setQuery(query)}
      pages={store.pageStack}
      onPagesChange={(pages) => store.setPageStack(pages)}
      onValueChange={(value) => store.setHighlighted(value)}
      status={store.isSearching ? "loading" : "idle"}
      pendingAnnouncement={intl.formatMessage(messages.pending)}
      announcement={(change) => {
        if (change.type !== "results") return null;
        return change.loading
          ? intl.formatMessage(messages.searching)
          : intl.formatMessage(messages.resultCount, { count: change.count });
      }}
    >
      <div className="flex h-13 shrink-0 items-center gap-2.5 border-b border-border px-4">
        {page ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => {
              controller.pop();
              controller.focus();
            }}
          >
            <BackIcon aria-hidden />
            <span className="sr-only">
              <FormattedMessage {...messages.back} />
            </span>
            {page.title}
          </Button>
        ) : (
          <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        )}
        <CommandInput
          aria-label={label}
          placeholder={label}
          onKeyDown={openInNewTab}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground"
        />
        {store.isSearching ? <Spinner aria-hidden tone="subtle" /> : null}
      </div>
      <ScrollArea
        overscroll="contain"
        height="fill"
        list={
          <CommandList className="p-1.5">
            <CommandPage value={store.currentPageId ?? undefined}>
              <SearchMatchProvider matcher={matcher}>
                {sections.map((section) => (
                  <CommandGroup key={section.id}>
                    <CommandGroupLabel
                      className={cn(
                        "px-2.5 pt-2.5 pb-1 text-xs font-medium text-muted-foreground",
                        // The open page already shows this name beside the search field.
                        page && section.label === page.title && "sr-only",
                      )}
                    >
                      {section.id === COMMAND_MENU_RECENT_SECTION_ID ? (
                        <FormattedMessage {...messages.recent} />
                      ) : (
                        section.label
                      )}
                    </CommandGroupLabel>
                    {section.commands.map((entry) => (
                      <CommandMenuRow
                        key={entry.command.id}
                        {...entry}
                        resolveHref={resolveHref}
                        onSelect={select}
                      />
                    ))}
                  </CommandGroup>
                ))}
              </SearchMatchProvider>
            </CommandPage>
          </CommandList>
        }
      />
      <CommandEmpty>
        {store.visibleCommandCount === 0 ? (
          <div className="px-4 py-10 text-center text-sm wrap-anywhere text-muted-foreground">
            {store.isSearching ? (
              <FormattedMessage {...messages.searching} />
            ) : store.trimmedQuery ? (
              <FormattedMessage {...messages.empty} values={{ query: store.trimmedQuery }} />
            ) : (
              <FormattedMessage {...messages.emptyPage} />
            )}
          </div>
        ) : null}
      </CommandEmpty>
      <CommandMenuFooter store={store} onRetry={retry} />
    </Command>
  );
});

function isModifiedClick(event: Event) {
  return (
    event instanceof globalThis.MouseEvent &&
    (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  );
}

function CommandMenuRow({
  command,
  origin,
  resolveHref,
  onSelect,
}: CommandMenuVisibleCommand & {
  resolveHref: (href: string) => string;
  onSelect: (command: CommandMenuCommand, event: Event) => void | Promise<void>;
}) {
  const { icon: Icon } = command;
  const detail = command.detail ?? origin;

  return (
    <CommandItem
      value={command.id}
      label={command.label}
      disabled={command.disabled}
      page={"opens" in command ? command.opens.id : undefined}
      render={
        "href" in command ? <a href={resolveHref(command.href)} draggable={false} /> : undefined
      }
      onSelect={(event) => onSelect(command, event)}
      className="flex min-h-10 cursor-default scroll-my-1.5 items-center gap-2.5 rounded-lg px-2.5 text-sm text-foreground outline-none select-none data-disabled:opacity-50 data-highlighted:bg-accent"
    >
      {(state) => (
        <>
          {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" /> : null}
          <span className="truncate">
            <SearchMatch text={command.label} />
          </span>
          {detail ? (
            <span className="min-w-0 truncate text-muted-foreground">
              <SearchMatch text={detail} />
            </span>
          ) : null}
          <span className="ms-auto flex shrink-0 items-center gap-2 ps-2 text-muted-foreground">
            {state.pending ? (
              <Spinner aria-hidden />
            ) : state.error !== undefined ? (
              <span className="flex items-center gap-1.5 text-foreground">
                <WarningCircleIcon aria-hidden className="size-4 text-destructive" />
                <FormattedMessage {...messages.failed} />
              </span>
            ) : null}
            {command.checked ? (
              <>
                <CheckIcon aria-hidden className="size-4 text-foreground" />
                <span className="sr-only">
                  <FormattedMessage {...messages.current} />
                </span>
              </>
            ) : null}
            {command.shortcut ? <Shortcut keys={command.shortcut} aria-hidden /> : null}
            {"opens" in command ? <NextIcon aria-hidden className="size-4" /> : null}
          </span>
        </>
      )}
    </CommandItem>
  );
}

function KeyHint({ keys, children }: { keys: readonly string[]; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      {children}
      <KbdGroup>
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </KbdGroup>
    </span>
  );
}

const CommandMenuFooter = observer(function CommandMenuFooter({
  store,
  onRetry,
}: {
  store: CommandMenuStore;
  onRetry: () => void;
}) {
  const command = store.highlightedCommand;
  const escapeAction = store.query
    ? messages.keyClear
    : store.currentPageId
      ? messages.back
      : messages.keyClose;
  return (
    <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-border px-4 text-xs text-muted-foreground">
      <div className="flex min-w-0 items-center gap-1.5">
        <span role="status" className="min-w-0 truncate empty:hidden">
          {store.hasSearchError ? <FormattedMessage {...messages.searchError} /> : null}
        </span>
        {store.hasSearchError ? (
          <Button variant="link" size="xs" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        ) : (
          <span aria-hidden className="flex items-center gap-4 max-sm:hidden">
            {command ? (
              <KeyHint keys={["↑", "↓"]}>
                <FormattedMessage {...messages.keyMove} />
              </KeyHint>
            ) : null}
            <KeyHint keys={["Esc"]}>
              <FormattedMessage {...escapeAction} />
            </KeyHint>
          </span>
        )}
      </div>
      {command ? (
        <span aria-hidden className="flex shrink-0 items-center gap-4">
          {"href" in command ? (
            <span className="flex items-center gap-1.5 max-sm:hidden">
              <FormattedMessage {...messages.actionOpenInNewTab} />
              <Shortcut keys={COMMAND_MENU_NEW_TAB_SHORTCUT} />
            </span>
          ) : null}
          <KeyHint keys={["↵"]}>
            <FormattedMessage
              {...("href" in command
                ? messages.actionOpen
                : "opens" in command
                  ? messages.actionShowMore
                  : messages.actionRun)}
            />
          </KeyHint>
        </span>
      ) : null}
    </div>
  );
});

/** Opens the menu. Shows its shortcut, unless the page uses those keys for something else. */
export const CommandMenuTrigger = observer(function CommandMenuTrigger({
  shortcut = COMMAND_MENU_SHORTCUT,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "className" | "render" | "size" | "variant"> & {
  shortcut?: string | null;
}) {
  const store = useCommandMenu();

  return (
    <Button
      variant="outline"
      size="sm"
      aria-haspopup="dialog"
      aria-expanded={store.isOpen}
      onClick={(event) => {
        onClick?.(event);
        store.open();
      }}
      {...props}
    >
      <MagnifyingGlassIcon aria-hidden />
      <span className="max-sm:sr-only">
        <FormattedMessage {...messages.trigger} />
      </span>
      {shortcut ? <Shortcut keys={shortcut} aria-hidden hideBelow="small" /> : null}
    </Button>
  );
});
