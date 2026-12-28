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
import { announce } from "@ui-sdk/core";
import { ArrowSquareOutIcon, DotsThreeIcon, LinkIcon } from "@phosphor-icons/react";
import {
  cloneElement,
  createContext,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyStateIcon } from "@/components/ui/copy-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuContextTrigger,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCopy } from "@/components/ui/use-copy";

import { rowMenuMessages as messages } from "./row-menu.messages";

const TEXT_FIELD_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

const RIGHT_BUTTON = 2;

/** Outlines a card while its menu is open. A `TableRow` does this by itself. */
export const ROW_MENU_OPEN_CLASS_NAME =
  "data-open:outline-2 data-open:-outline-offset-2 data-open:outline-primary/50 has-[[data-row-menu-button][data-open]]:outline-2 has-[[data-row-menu-button][data-open]]:-outline-offset-2 has-[[data-row-menu-button][data-open]]:outline-primary/50";

/**
 * Whether the browser's own menu is more useful than ours: in a text field, where it fixes spelling
 * and pastes; over text the person selected, to copy it; and with Shift held, to get past our menu.
 */
export function wantsNativeMenu(event: SyntheticEvent<Element, MouseEvent>) {
  // Shift+F10 also opens the menu, but presses no mouse button.
  if (event.nativeEvent.shiftKey && event.nativeEvent.button === RIGHT_BUTTON) return true;
  const target = event.target;
  if (target instanceof Element && target.closest(TEXT_FIELD_SELECTOR)) return true;
  const selection = event.currentTarget.ownerDocument.getSelection();
  return Boolean(
    selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode),
  );
}

type RowMenuContextValue = {
  label: string;
  hasItems: boolean;
  disabled: boolean;
  copied: boolean;
  copyLink: (href: string) => Promise<void>;
};

const RowMenuContext = createContext<RowMenuContextValue | null>(null);

function useRowMenu(part: string) {
  const menu = useContext(RowMenuContext);
  if (!menu) throw new Error(`<${part}> must be used inside <RowMenu>.`);
  return menu;
}

export type RowMenuProps = {
  /** Names the menu and its button, such as "Actions for Pricing page". */
  label: string;
  /** `DropdownMenu` items. Null leaves the browser's menu, and the row has no button. */
  items: ReactNode;
  /** The row is busy, so its menu doesn't open. */
  disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * One `TableRow`, or a card that takes a `ref` and event handlers. A card marks itself while the
   * menu is open with `ROW_MENU_OPEN_CLASS_NAME`.
   */
  children: ReactElement;
};

/** What a list needs to know to give a row its menu. */
export type RowMenuContent = Omit<RowMenuProps, "children">;

/**
 * The menu of one row or card. It opens at the pointer on a right-click or long press, and from the
 * `RowMenuButton` in the row, so both always offer the same. On a phone the button opens a sheet. Order the items: open, change, share,
 * then delete in red. Leave out what the person can't do.
 */
export function RowMenu({ label, items, disabled = false, onOpenChange, children }: RowMenuProps) {
  const intl = useIntl();
  const { copied, copy } = useCopy();
  const [fromButton, setFromButton] = useState(false);
  const copyLink = async (href: string) => {
    // The menu has closed by now, so its button shows the tick.
    if (await copy(href)) announce(intl.formatMessage(messages.linkCopied));
  };
  const hasItems = items !== null && items !== undefined && items !== false;

  return (
    <RowMenuContext value={{ label, hasItems, disabled, copied, copyLink }}>
      <DropdownMenu
        presentation="auto"
        onOpenChange={(open, { event }) => {
          if (open) {
            const target = event?.type === "contextmenu" ? null : event?.target;
            setFromButton(
              target instanceof Element && target.closest("[data-row-menu-button]") !== null,
            );
          }
          onOpenChange?.(open);
        }}
      >
        <DropdownMenuContextTrigger
          disabled={disabled || !hasItems}
          outline={false}
          render={children}
          onContextMenuCapture={(event) => {
            if (wantsNativeMenu(event)) event.stopPropagation();
          }}
        />
        <DropdownMenuContent
          aria-label={label}
          align={fromButton ? "end" : "start"}
          collisionPadding={8}
          fadeIn={fromButton}
        >
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    </RowMenuContext>
  );
}

/** Opens the menu of its `RowMenu`, for people who don't right-click. Put it last in the row. */
export function RowMenuButton() {
  const { label, hasItems, disabled, copied } = useRowMenu("RowMenuButton");
  if (!hasItems) return null;
  return (
    <DropdownMenuTrigger
      data-row-menu-button=""
      render={
        <Button
          type="button"
          size="icon-xs"
          variant="quiet"
          aria-label={label}
          disabled={disabled}
        />
      }
    >
      <CopyStateIcon copied={copied}>
        <DotsThreeIcon weight="bold" />
      </CopyStateIcon>
    </DropdownMenuTrigger>
  );
}

/**
 * The first items of a row that has a page: open it here or in a new tab, and copy its link. The
 * browser's menu has the last two, and ours takes its place.
 */
export function RowMenuLinkItems({
  link,
  icon,
  children,
}: {
  /** The link to the page, without children. */
  link: ReactElement;
  icon: ReactNode;
  /** What opening it is called, such as "Open project". */
  children: ReactNode;
}) {
  const { copyLink } = useRowMenu("RowMenuLinkItems");
  const newTab = useRef<HTMLDivElement>(null);
  return (
    <>
      <DropdownMenuItem render={link}>
        {icon}
        {children}
      </DropdownMenuItem>
      <DropdownMenuItem
        ref={newTab}
        render={cloneElement(link as ReactElement<ComponentProps<"a">>, {
          target: "_blank",
          rel: "noopener",
        })}
      >
        <ArrowSquareOutIcon />
        <FormattedMessage {...messages.openInNewTab} />
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          const anchor: Element | null = newTab.current;
          if (anchor instanceof HTMLAnchorElement) void copyLink(anchor.href);
        }}
      >
        <LinkIcon />
        <FormattedMessage {...messages.copyLink} />
      </DropdownMenuItem>
    </>
  );
}
