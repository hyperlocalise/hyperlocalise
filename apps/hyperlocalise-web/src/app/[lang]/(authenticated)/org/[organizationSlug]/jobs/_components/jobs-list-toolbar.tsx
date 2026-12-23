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
import { XIcon, FunnelIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Text } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { SearchField } from "@/components/ui/search-field";

import { FilterField, FilterSelectTrigger } from "@/components/ui/filter-field";
import { getJobsStatusFilterMessage, jobsPageViewMessages } from "./jobs-page-view.messages";
import {
  getActiveJobsFilterChips,
  JOBS_LIST_STATUS_FILTERS,
  type JobsListFilterChip,
  type JobsListStatusFilter,
} from "./jobs-list-url-state";
import { jobsListToolbarMessages as messages } from "./jobs-list-toolbar.messages";

function formatJobsFilterChipLabel(
  intl: ReturnType<typeof useIntl>,
  chip: JobsListFilterChip,
): string {
  if (chip.key === "available") {
    return intl.formatMessage(messages.availableToMe);
  }
  if (chip.key === "status") {
    return intl.formatMessage(messages.chipStatus, {
      value: intl.formatMessage(getJobsStatusFilterMessage(chip.value)),
    });
  }
  return intl.formatMessage(messages.chipSearch, { value: chip.value });
}

export function JobsListToolbar({
  searchDraft,
  onSearchDraftChange,
  statusFilter,
  onStatusFilterChange,
  onClearFilters,
  showStatusFilter = true,
  availableOnly,
  onAvailableOnlyChange,
  trailing,
}: {
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  statusFilter: JobsListStatusFilter;
  onStatusFilterChange: (status: JobsListStatusFilter) => void;
  onClearFilters: () => void;
  showStatusFilter?: boolean;
  /** Set to offer the Available to me filter: tasks nobody has yet that the reader may claim. */
  availableOnly?: boolean;
  onAvailableOnlyChange?: (availableOnly: boolean) => void;
  trailing?: ReactNode;
}) {
  const intl = useIntl();
  const chips = getActiveJobsFilterChips({
    search: searchDraft,
    status: showStatusFilter ? statusFilter : "all",
    availableOnly: Boolean(onAvailableOnlyChange && availableOnly),
  });
  const hasActiveFilters = chips.length > 0;
  const filterChipCount = chips.filter((chip) => chip.key !== "search").length;

  return (
    <Rows spacing="1.5u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <div className="min-w-[12rem] flex-1 md:max-w-md">
          <SearchField
            pageSearch
            value={searchDraft}
            onValueChange={onSearchDraftChange}
            placeholder={intl.formatMessage(jobsPageViewMessages.filterSearchPlaceholder)}
            label={intl.formatMessage(messages.searchLabel)}
          />
        </div>

        {showStatusFilter ? (
          <Popover>
            <PopoverTrigger
              render={<Button type="button" variant="outline" size="sm" className="gap-1.5" />}
            >
              <FunnelIcon className="size-3.5" />
              {filterChipCount > 0 ? (
                <FormattedMessage
                  {...messages.filterButtonWithCount}
                  values={{ count: filterChipCount }}
                />
              ) : (
                <FormattedMessage {...messages.filterButton} />
              )}
            </PopoverTrigger>
            <PopoverContent align="end" padding="1.5u" spacing="1.5u">
              <PopoverHeader className="px-1">
                <PopoverTitle className="text-sm font-medium">
                  <FormattedMessage {...messages.filterPopoverTitle} />
                </PopoverTitle>
              </PopoverHeader>
              <FilterField
                label={intl.formatMessage(messages.statusLabel)}
                renderControl={(controlProps) => (
                  <Select
                    value={statusFilter}
                    onValueChange={(value) =>
                      onStatusFilterChange((value ?? "all") as JobsListStatusFilter)
                    }
                  >
                    <FilterSelectTrigger {...controlProps}>
                      <SelectValue>
                        {intl.formatMessage(getJobsStatusFilterMessage(statusFilter))}
                      </SelectValue>
                    </FilterSelectTrigger>
                    <SelectContent>
                      {JOBS_LIST_STATUS_FILTERS.map((status) => {
                        const label = intl.formatMessage(getJobsStatusFilterMessage(status));
                        return (
                          <SelectItem key={status} value={status} label={label}>
                            {label}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                )}
              />
              {onAvailableOnlyChange ? (
                <Box display="flex" alignY="center" spacing="1u" paddingX="0.5u">
                  <Checkbox
                    id="jobs-filter-available"
                    checked={availableOnly === true}
                    onCheckedChange={(checked) => onAvailableOnlyChange(checked === true)}
                  />
                  <Label htmlFor="jobs-filter-available" weight="regular">
                    <FormattedMessage {...messages.availableToMe} />
                  </Label>
                </Box>
              ) : null}
            </PopoverContent>
          </Popover>
        ) : null}

        {trailing}
      </Row>

      {hasActiveFilters ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {chips.map((chip) => {
            const label = formatJobsFilterChipLabel(intl, chip);
            return (
              <Badge key={chip.key} variant="secondary" className="pe-1">
                <Text tagName="span" size="inherit">
                  {label}
                </Text>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  shape="pill"
                  className="size-[18px]"
                  aria-label={intl.formatMessage(messages.removeChipAriaLabel, { label })}
                  onClick={() => {
                    if (chip.key === "search") {
                      onSearchDraftChange("");
                      return;
                    }
                    if (chip.key === "available") {
                      onAvailableOnlyChange?.(false);
                      return;
                    }
                    onStatusFilterChange("all");
                  }}
                >
                  <XIcon className="size-3.5" />
                </Button>
              </Badge>
            );
          })}
          <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
            <FormattedMessage {...messages.clearFilters} />
          </Button>
        </Row>
      ) : null}
    </Rows>
  );
}
