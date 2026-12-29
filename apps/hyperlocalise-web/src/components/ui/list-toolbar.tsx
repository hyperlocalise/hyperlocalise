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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { listToolbarMessages } from "./list-toolbar.messages";
import { PageActions } from "./page-actions";
import { PageHeader } from "./page-header";
import { ExpandingSearchField, SearchField } from "./search-field";
import { ViewToolbar, ViewToolbarControls } from "./view-toolbar";

/** What people type to search a list. */
export type ListToolbarSearch = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** The field's name. "Search" when it is left out. */
  label?: string;
};

/**
 * The one line above every list: its views, then search, filters, display and the page's main
 * button. Figures go above it as a `StatGroup`, and the list ends with `ListEnd`.
 */
export function ListToolbar({
  title,
  views,
  search,
  controls,
  actions,
  children,
}: {
  /** The page's name, for people who can't see the path above it. Leave it out where a title shows. */
  title?: ReactNode;
  /** `ViewToolbarViews`, or `ViewToolbarSavedViews`. Without views, the search field starts the line. */
  views?: ReactNode;
  search?: ListToolbarSearch;
  /** The filter menu, then the display menu or `TableColumnsMenu`. */
  controls?: ReactNode;
  /** The page's buttons, the main one last. On a phone they are in the bar at the bottom. */
  actions?: ReactNode;
  /** What belongs right below the line: `SavedViewEditor`, `ViewToolbarActiveFilters`. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const searchField = search
    ? {
        label: search.label ?? intl.formatMessage(listToolbarMessages.search),
        placeholder: search.placeholder,
        value: search.value,
        onValueChange: search.onChange,
        pageSearch: true,
      }
    : null;
  return (
    <div data-slot="list-toolbar" className="min-w-0 empty:hidden">
      {title ? <PageHeader title={title} /> : null}
      {views || searchField || controls || actions ? (
        <ViewToolbar variant="page">
          {views ??
            (searchField ? <SearchField {...searchField} size="compact" width="medium" /> : null)}
          <ViewToolbarControls>
            {views && searchField ? (
              <ExpandingSearchField {...searchField} triggerVariant="quiet" />
            ) : null}
            {controls}
            {actions ? (
              <div className="ms-1.5 empty:hidden max-sm:ms-0">
                <PageActions>{actions}</PageActions>
              </div>
            ) : null}
          </ViewToolbarControls>
        </ViewToolbar>
      ) : null}
      {children}
    </div>
  );
}
