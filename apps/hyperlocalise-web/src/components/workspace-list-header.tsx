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
import { PageHeader } from "@/components/ui/page-header";
import { type ReactNode } from "react";
import { FunnelSimpleIcon } from "@phosphor-icons/react";
import { defineMessages, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ExpandingSearchField, SearchField } from "@/components/ui/search-field";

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
}: WorkspaceListHeaderProps) {
  const intl = useIntl();
  const searchProps = {
    label: intl.formatMessage(workspaceListHeaderMessages.search),
    placeholder: search?.placeholder,
    value: search?.value ?? "",
    onValueChange: (value: string) => search?.onChange(value),
    pageSearch: true,
  };

  return (
    <PageHeader
      title={title}
      actions={
        <>
          {search ? (
            searchAlwaysOpen ? (
              <SearchField {...searchProps} size="compact" width="medium" />
            ) : (
              <ExpandingSearchField {...searchProps} />
            )
          ) : null}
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
          {statusLabel ? (
            <span className="text-xs text-muted-foreground">{statusLabel}</span>
          ) : null}
          {actions}
        </>
      }
    >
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
    </PageHeader>
  );
}
