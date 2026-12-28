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
import { FunnelXIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";
import { Row } from "./layout/row";
import {
  nothingFoundFilterTitles,
  nothingFoundMessages as messages,
  nothingFoundPlaces,
  nothingFoundTitles,
  type NothingFoundThings,
} from "./nothing-found.messages";

/** What was searched for and the ways out, for a view that shows `NothingFound` itself. */
export type NothingFoundSearch = Pick<
  ComponentProps<typeof NothingFound>,
  "query" | "isFiltered" | "onClearSearch" | "onClearFilters"
>;

/**
 * Stands in for the rows of a list when a search or filters leave none: what was typed, where it
 * looked, and a way out. Show it once the search has answered, never while it runs. For a list that
 * has nothing in it at all, use `Empty`.
 */
export function NothingFound({
  things,
  query = "",
  isFiltered = false,
  searched,
  onClearSearch,
  onClearFilters,
  details,
  children,
  size = "default",
  frame,
}: {
  /** What the list holds. A new kind of list adds its sentence to `nothing-found.messages.ts`. */
  things: NothingFoundThings;
  /** What people typed. */
  query?: string;
  /** Whether anything other than the search narrows the list. */
  isFiltered?: boolean;
  /** Which texts were searched, for a list that searches more or less than usual. */
  searched?: ReactNode;
  onClearSearch?: () => void;
  /** Turns the filters off and keeps the search. */
  onClearFilters?: () => void;
  /** More about the search, such as which filters are on. */
  details?: ReactNode;
  /** Other ways out, such as searching somewhere else. They come first. */
  children?: ReactNode;
} & Pick<ComponentProps<typeof Empty>, "size" | "frame">) {
  const typed = query.trim();
  const places = nothingFoundPlaces[things];
  const where = searched ?? (places ? <FormattedMessage {...places} /> : null);
  const canClearSearch = typed !== "" && onClearSearch !== undefined;
  const canClearFilters = isFiltered && onClearFilters !== undefined;
  return (
    <Empty size={size} frame={frame} role="status" data-nothing-found={things}>
      <EmptyHeader>
        <EmptyTitle typographyRole="label-title">
          <Row spacing="1u" alignY="center" alignX="center" width="auto">
            <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 wrap-anywhere">
              <FormattedMessage
                {...(typed ? nothingFoundTitles : nothingFoundFilterTitles)[things]}
                values={{ query: typed }}
              />
            </span>
          </Row>
        </EmptyTitle>
        {typed && (where || isFiltered) ? (
          <EmptyDescription>
            {where} {isFiltered ? <FormattedMessage {...messages.filtersOn} /> : null}
          </EmptyDescription>
        ) : null}
        {details}
      </EmptyHeader>
      {children || canClearSearch || canClearFilters ? (
        <EmptyContent>
          <Row spacing="1u" alignX="center" wrap="wrap" width="auto" constrainChildren={false}>
            {children}
            {canClearFilters ? (
              <Button type="button" variant="outline" size="sm" onClick={onClearFilters}>
                <FunnelXIcon aria-hidden />
                <FormattedMessage {...messages.clearFilters} />
              </Button>
            ) : null}
            {canClearSearch ? (
              <Button type="button" variant="outline" size="sm" onClick={onClearSearch}>
                <XIcon aria-hidden />
                <FormattedMessage {...messages.clearSearch} />
              </Button>
            ) : null}
          </Row>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
