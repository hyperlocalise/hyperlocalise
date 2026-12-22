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
import { FunnelSimpleIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { defineMessages, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";

export const workspaceListViewMessages = defineMessages({
  all: {
    id: "365g3IGZa5",
    defaultMessage: "All",
    description: "View showing all resources",
  },
  workspace: {
    id: "2EMfW9NCLA",
    defaultMessage: "Workspace",
    description: "View showing workspace-managed resources",
  },
  external: {
    id: "uIR8RuFMK1",
    defaultMessage: "External TMS",
    description: "View showing external TMS resources",
  },
});

export type WorkspaceListView = {
  value: string;
  label: string;
};

export type WorkspaceListHeaderProps = {
  title: string;
  /** The view switcher is left out when there are none. */
  views?: readonly WorkspaceListView[];
  selectedView?: string;
  onViewChange?: (value: string) => void;
  statusLabel?: string;
  search?: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
  };
  filters?: ReactNode;
  activeFilterCount?: number;
  actions?: ReactNode;
  searchAlwaysOpen?: boolean;
  showTitle?: boolean;
};

/** A compact, controlled list toolbar with expandable search and filter controls. */
export function WorkspaceListHeader({
  title,
  views = [],
  selectedView,
  onViewChange,
  search,
  filters,
  activeFilterCount = 0,
  actions,
  statusLabel,
  searchAlwaysOpen = false,
  showTitle = false,
}: WorkspaceListHeaderProps) {
  const intl = useIntl();
  const [searchOpen, setSearchOpen] = useState(searchAlwaysOpen || Boolean(search?.value));
  const searchRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (searchOpen && !searchAlwaysOpen) searchRef.current?.focus();
  }, [searchAlwaysOpen, searchOpen]);

  function closeSearch() {
    search?.onChange("");
    if (searchAlwaysOpen) {
      searchRef.current?.focus();
    } else {
      setSearchOpen(false);
      searchButtonRef.current?.focus();
    }
  }

  return (
    <header
      className="flex w-full flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
      data-slot="workspace-list-header"
    >
      {showTitle ? (
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      ) : (
        <h1 className="sr-only">{title}</h1>
      )}
      {views.length > 0 ? (
        <div
          role="group"
          aria-label={intl.formatMessage(workspaceListHeaderMessages.view)}
          className="flex min-w-0 flex-wrap items-center gap-1.5"
        >
          <span className="me-1 text-xs font-medium text-muted-foreground">
            {intl.formatMessage(workspaceListHeaderMessages.view)}
          </span>
          {views.map((view) => (
            <Button
              key={view.value}
              type="button"
              variant="pill"
              size="compact"
              aria-pressed={selectedView === view.value}
              onClick={() => onViewChange?.(view.value)}
            >
              {view.label}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="ms-auto flex min-w-0 flex-wrap items-center gap-1.5 lg:justify-end">
        {search &&
          (searchAlwaysOpen || searchOpen || search.value ? (
            <div className="flex items-center gap-1 rounded-full border border-border bg-background ps-2">
              <MagnifyingGlassIcon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <Input
                ref={searchRef}
                type="search"
                aria-label={intl.formatMessage(workspaceListHeaderMessages.search)}
                placeholder={search.placeholder}
                value={search.value}
                size="compact"
                className="w-40 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 md:w-56"
                onChange={(event) => search.onChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") closeSearch();
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-compact"
                aria-label={intl.formatMessage(workspaceListHeaderMessages.closeSearch)}
                onClick={closeSearch}
              >
                <XIcon />
              </Button>
            </div>
          ) : (
            <Button
              ref={searchButtonRef}
              type="button"
              variant="pill"
              size="icon-compact"
              aria-label={intl.formatMessage(workspaceListHeaderMessages.search)}
              onClick={() => setSearchOpen(true)}
            >
              <MagnifyingGlassIcon />
            </Button>
          ))}
        {filters ? (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="pill"
                  size={activeFilterCount ? "compact" : "icon-compact"}
                  aria-label={intl.formatMessage(workspaceListHeaderMessages.filters)}
                  data-active={activeFilterCount ? "" : undefined}
                />
              }
            >
              <FunnelSimpleIcon />
              {activeFilterCount || null}
            </PopoverTrigger>
            <PopoverContent align="end" width="lg">
              {filters}
            </PopoverContent>
          </Popover>
        ) : null}
        {statusLabel ? <span className="text-xs text-muted-foreground">{statusLabel}</span> : null}
        {actions ? <div className="ms-1 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
