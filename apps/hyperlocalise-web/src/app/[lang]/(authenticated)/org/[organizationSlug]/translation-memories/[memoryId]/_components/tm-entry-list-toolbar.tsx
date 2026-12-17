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
import { useEffect, useState, type ReactNode } from "react";
import {
  CaretDownIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";

import { IssueLocalePicker } from "../../../_components/issue-detail/issue-locale-picker";
import {
  WorkspaceFilterField,
  workspaceFilterTriggerClassName,
} from "../../../_components/workspace-resource-shared";
import { tmEntryExplorerMessages as messages } from "./tm-entry-explorer.messages";
import {
  getActiveTmEntryFilterChips,
  isUuid,
  TM_ENTRY_ORIGINS,
  TM_ENTRY_PROVIDERS,
  TM_ENTRY_SORT_DIRS,
  TM_ENTRY_SORTS,
  type TmEntryFilterChip,
  type TmEntryListUrlState,
  type TmEntryReviewStatus,
  type TmEntrySort,
  type TmEntrySortDir,
} from "./tm-entry-list-state";

function reviewStatusLabel(intl: ReturnType<typeof useIntl>, status: TmEntryReviewStatus): string {
  switch (status) {
    case "approved":
      return intl.formatMessage(messages.reviewApproved);
    case "pending":
      return intl.formatMessage(messages.reviewPending);
    case "rejected":
      return intl.formatMessage(messages.reviewRejected);
  }
}

function originLabel(intl: ReturnType<typeof useIntl>, origin: string): string {
  switch (origin) {
    case "manual":
      return intl.formatMessage(messages.originManual);
    case "import":
      return intl.formatMessage(messages.originImport);
    case "sync":
      return intl.formatMessage(messages.originSync);
    case "file_job":
      return intl.formatMessage(messages.originFileJob);
    case "approved_job":
      return intl.formatMessage(messages.originApprovedJob);
    default:
      return origin;
  }
}

function sortLabel(intl: ReturnType<typeof useIntl>, sort: TmEntrySort): string {
  return intl.formatMessage(
    sort === "updated_at" ? messages.sortUpdatedAt : messages.sortCreatedAt,
  );
}

function sortDirLabel(intl: ReturnType<typeof useIntl>, sortDir: TmEntrySortDir): string {
  return intl.formatMessage(sortDir === "asc" ? messages.sortDirAsc : messages.sortDirDesc);
}

function formatChipLabel(intl: ReturnType<typeof useIntl>, chip: TmEntryFilterChip): string {
  switch (chip.key) {
    case "search":
      return intl.formatMessage(messages.chipSearch, { value: chip.value });
    case "sourceLocale":
      return intl.formatMessage(messages.chipSourceLocale, {
        value: formatLocaleOptionLabel(intl, chip.value),
      });
    case "targetLocale":
      return intl.formatMessage(messages.chipTargetLocale, {
        value: formatLocaleOptionLabel(intl, chip.value),
      });
    case "reviewStatus":
      return intl.formatMessage(messages.chipReviewStatus, {
        value: reviewStatusLabel(intl, chip.value),
      });
    case "sameAsSource":
      return intl.formatMessage(messages.chipSameAsSource);
    case "origin":
      return intl.formatMessage(messages.chipOrigin, { value: originLabel(intl, chip.value) });
    case "provider":
      return intl.formatMessage(messages.chipProvider, { value: chip.value });
    case "createdByUserId":
      return intl.formatMessage(messages.chipCreator, { value: chip.value });
    case "modifiedFrom":
      return intl.formatMessage(messages.chipModifiedFrom, { value: chip.value });
    case "modifiedTo":
      return intl.formatMessage(messages.chipModifiedTo, { value: chip.value });
    case "importBatchId":
      return intl.formatMessage(messages.chipImportBatch, { value: chip.value });
  }
}

const TOOL_CLASS =
  "size-7 rounded-full border border-border text-muted-foreground hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground";

type ReviewView = "all" | TmEntryReviewStatus;

const REVIEW_VIEWS: ReviewView[] = ["all", "approved", "pending", "rejected"];

function reviewViewLabel(
  intl: ReturnType<typeof useIntl>,
  view: ReviewView,
  counts: { pending: number; rejected: number },
): string {
  switch (view) {
    case "all":
      return intl.formatMessage(messages.reviewTabAll);
    case "approved":
      return intl.formatMessage(messages.reviewTabApproved);
    case "pending":
      return intl.formatMessage(messages.reviewTabDrafts, { count: counts.pending });
    case "rejected":
      return intl.formatMessage(messages.reviewTabRejected, { count: counts.rejected });
  }
}

function commitUuidFilter(value: string, onCommit: (next: string | undefined) => void): void {
  const trimmed = value.trim();
  if (!trimmed) {
    onCommit(undefined);
    return;
  }
  if (isUuid(trimmed)) {
    onCommit(trimmed.toLowerCase());
  }
}

export function TmEntryListToolbar({
  state,
  searchDraft,
  localeOptions,
  onSearchDraftChange,
  onStateChange,
  onClearFilters,
  reviewCounts,
}: {
  state: TmEntryListUrlState;
  searchDraft: string;
  localeOptions: string[];
  onSearchDraftChange: (value: string) => void;
  onStateChange: (patch: Partial<TmEntryListUrlState>) => void;
  onClearFilters: () => void;
  /** Draft and rejected counts for the review views. */
  reviewCounts: { pending: number; rejected: number };
}) {
  const intl = useIntl();
  const [searchOpen, setSearchOpen] = useState(false);
  // The review views show the review state, so it gets no chip.
  const chips = getActiveTmEntryFilterChips(state).filter((chip) => chip.key !== "reviewStatus");
  const filterChipCount = chips.filter((chip) => chip.key !== "search").length;
  const searchVisible = searchOpen || searchDraft !== "";
  const activeView: ReviewView = state.reviewStatus ?? "all";
  const searchLabel = intl.formatMessage(messages.searchLabel);
  const filterLabel = intl.formatMessage(messages.filterButton);
  const displayLabel = intl.formatMessage(messages.displayButton);
  const advancedFiltersActive = Boolean(
    state.origin ||
    state.provider ||
    state.createdByUserId ||
    state.modifiedFrom ||
    state.modifiedTo ||
    state.importBatchId,
  );
  const [creatorDraft, setCreatorDraft] = useState(state.createdByUserId ?? "");
  const [importBatchDraft, setImportBatchDraft] = useState(state.importBatchId ?? "");

  useEffect(() => {
    setCreatorDraft(state.createdByUserId ?? "");
  }, [state.createdByUserId]);

  useEffect(() => {
    setImportBatchDraft(state.importBatchId ?? "");
  }, [state.importBatchId]);

  const sortOptions = TM_ENTRY_SORTS.map((value) => ({
    value,
    label: sortLabel(intl, value),
  }));
  const sortDirOptions = TM_ENTRY_SORT_DIRS.map((value) => ({
    value,
    label: sortDirLabel(intl, value),
  }));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="radiogroup"
          aria-label={intl.formatMessage(messages.reviewTabsLabel)}
          className="flex flex-wrap items-center gap-1.5"
        >
          {REVIEW_VIEWS.map((view) => {
            const on = activeView === view;
            return (
              <Button
                key={view}
                type="button"
                variant="pill"
                size="compact"
                role="radio"
                aria-checked={on}
                data-pressed={on ? "" : undefined}
                onClick={() => {
                  if (!on) onStateChange({ reviewStatus: view === "all" ? undefined : view });
                }}
                className="text-sm"
              >
                {reviewViewLabel(intl, view, reviewCounts)}
              </Button>
            );
          })}
        </div>

        <div className="ms-auto flex items-center gap-1.5">
          {searchVisible ? (
            <Input
              autoFocus={searchOpen && searchDraft === ""}
              value={searchDraft}
              onChange={(event) => onSearchDraftChange(event.currentTarget.value)}
              onBlur={() => {
                if (searchDraft === "") setSearchOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  onSearchDraftChange("");
                  setSearchOpen(false);
                }
              }}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
              aria-label={searchLabel}
              className="h-7 w-56 rounded-full text-sm md:w-72"
            />
          ) : (
            <Tool label={searchLabel}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={TOOL_CLASS}
                aria-label={searchLabel}
                onClick={() => setSearchOpen(true)}
              >
                <MagnifyingGlassIcon />
              </Button>
            </Tool>
          )}

          <Popover>
            <Tool label={filterLabel}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn(TOOL_CLASS, "relative", filterChipCount > 0 && "text-foreground")}
                    aria-label={filterLabel}
                  />
                }
              >
                <FunnelSimpleIcon />
                {filterChipCount > 0 ? (
                  <span
                    aria-hidden
                    className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-primary-solid"
                  />
                ) : null}
              </PopoverTrigger>
            </Tool>
            <PopoverContent align="end" className="w-[22rem] gap-3 p-3 sm:w-[28rem]">
              <PopoverHeader className="px-1">
                <PopoverTitle className="text-sm font-medium">
                  <FormattedMessage {...messages.filterPopoverTitle} />
                </PopoverTitle>
              </PopoverHeader>
              <div className="grid gap-3 sm:grid-cols-2">
                <WorkspaceFilterField label={intl.formatMessage(messages.sourceLocaleLabel)}>
                  <IssueLocalePicker
                    value={state.sourceLocale}
                    locales={localeOptions}
                    allowClear
                    onValueChange={(locale) => onStateChange({ sourceLocale: locale ?? undefined })}
                    aria-label={intl.formatMessage(messages.sourceLocaleLabel)}
                    triggerClassName={workspaceFilterTriggerClassName}
                  />
                </WorkspaceFilterField>
                <WorkspaceFilterField label={intl.formatMessage(messages.targetLocaleLabel)}>
                  <IssueLocalePicker
                    value={state.targetLocale}
                    locales={localeOptions}
                    allowClear
                    onValueChange={(locale) => onStateChange({ targetLocale: locale ?? undefined })}
                    aria-label={intl.formatMessage(messages.targetLocaleLabel)}
                    triggerClassName={workspaceFilterTriggerClassName}
                  />
                </WorkspaceFilterField>
                <Collapsible defaultOpen={advancedFiltersActive} className="sm:col-span-2">
                  <CollapsibleTrigger
                    render={
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="w-full justify-between"
                      />
                    }
                  >
                    <FormattedMessage {...messages.moreFilters} />
                    <CaretDownIcon className="size-4" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="grid gap-3 pt-3 sm:grid-cols-2">
                    <WorkspaceFilterField label={intl.formatMessage(messages.originLabel)}>
                      <Select
                        value={state.origin ?? "all"}
                        onValueChange={(value) =>
                          onStateChange({
                            origin: value && value !== "all" ? value : undefined,
                          })
                        }
                      >
                        <SelectTrigger className={workspaceFilterTriggerClassName}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all" label={intl.formatMessage(messages.anyValue)}>
                            <FormattedMessage {...messages.anyValue} />
                          </SelectItem>
                          {TM_ENTRY_ORIGINS.map((origin) => (
                            <SelectItem
                              key={origin}
                              value={origin}
                              label={originLabel(intl, origin)}
                            >
                              {originLabel(intl, origin)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </WorkspaceFilterField>
                    <WorkspaceFilterField label={intl.formatMessage(messages.providerLabel)}>
                      <Select
                        value={state.provider ?? "all"}
                        onValueChange={(value) =>
                          onStateChange({
                            provider: value && value !== "all" ? value : undefined,
                          })
                        }
                      >
                        <SelectTrigger className={workspaceFilterTriggerClassName}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all" label={intl.formatMessage(messages.anyValue)}>
                            <FormattedMessage {...messages.anyValue} />
                          </SelectItem>
                          {TM_ENTRY_PROVIDERS.map((provider) => (
                            <SelectItem key={provider} value={provider} label={provider}>
                              {provider}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </WorkspaceFilterField>
                    <WorkspaceFilterField label={intl.formatMessage(messages.creatorLabel)}>
                      <Input
                        value={creatorDraft}
                        onChange={(event) => setCreatorDraft(event.currentTarget.value)}
                        onBlur={() =>
                          commitUuidFilter(creatorDraft, (createdByUserId) =>
                            onStateChange({ createdByUserId }),
                          )
                        }
                        placeholder={intl.formatMessage(messages.creatorPlaceholder)}
                        aria-label={intl.formatMessage(messages.creatorLabel)}
                        className="h-9"
                      />
                    </WorkspaceFilterField>
                    <WorkspaceFilterField label={intl.formatMessage(messages.modifiedFromLabel)}>
                      <Input
                        type="date"
                        value={state.modifiedFrom ?? ""}
                        onChange={(event) =>
                          onStateChange({
                            modifiedFrom: event.currentTarget.value || undefined,
                          })
                        }
                        aria-label={intl.formatMessage(messages.modifiedFromLabel)}
                        className="h-9"
                      />
                    </WorkspaceFilterField>
                    <WorkspaceFilterField label={intl.formatMessage(messages.modifiedToLabel)}>
                      <Input
                        type="date"
                        value={state.modifiedTo ?? ""}
                        onChange={(event) =>
                          onStateChange({
                            modifiedTo: event.currentTarget.value || undefined,
                          })
                        }
                        aria-label={intl.formatMessage(messages.modifiedToLabel)}
                        className="h-9"
                      />
                    </WorkspaceFilterField>
                    <WorkspaceFilterField
                      className="sm:col-span-2"
                      label={intl.formatMessage(messages.importBatchLabel)}
                    >
                      <Input
                        value={importBatchDraft}
                        onChange={(event) => setImportBatchDraft(event.currentTarget.value)}
                        onBlur={() =>
                          commitUuidFilter(importBatchDraft, (importBatchId) =>
                            onStateChange({ importBatchId }),
                          )
                        }
                        placeholder={intl.formatMessage(messages.importBatchPlaceholder)}
                        aria-label={intl.formatMessage(messages.importBatchLabel)}
                        className="h-9"
                      />
                    </WorkspaceFilterField>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </PopoverContent>
          </Popover>

          <Popover>
            <Tool label={displayLabel}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={TOOL_CLASS}
                    aria-label={displayLabel}
                  />
                }
              >
                <SlidersHorizontalIcon />
              </PopoverTrigger>
            </Tool>
            <PopoverContent align="end" className="w-84 gap-3">
              <div className="flex items-center gap-2 text-sm">
                <span className="flex-1 text-muted-foreground">
                  <FormattedMessage {...messages.sortByLabel} />
                </span>
                <Select
                  value={state.sort}
                  items={sortOptions}
                  onValueChange={(value) =>
                    onStateChange({ sort: (value ?? "created_at") as TmEntrySort })
                  }
                >
                  <SelectTrigger
                    size="sm"
                    className="w-32"
                    aria-label={intl.formatMessage(messages.sortByLabel)}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sortOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={state.sortDir}
                  items={sortDirOptions}
                  onValueChange={(value) =>
                    onStateChange({ sortDir: (value ?? "desc") as TmEntrySortDir })
                  }
                >
                  <SelectTrigger
                    size="sm"
                    className="w-32"
                    aria-label={intl.formatMessage(messages.orderLabel)}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sortDirOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => {
            const label = formatChipLabel(intl, chip);
            return (
              <span
                key={chip.key}
                className="inline-flex h-6 max-w-72 items-center gap-1.5 rounded-md bg-muted ps-2 pe-0.5 text-xs text-foreground"
              >
                <span className="truncate">{label}</span>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  className="size-5 rounded hover:bg-background/60"
                  aria-label={intl.formatMessage(messages.removeChipAriaLabel, { label })}
                  onClick={() => {
                    if (chip.key === "search") {
                      onSearchDraftChange("");
                    }
                    onStateChange({
                      [chip.key]: chip.key === "search" ? "" : undefined,
                    });
                  }}
                >
                  <XIcon aria-hidden className="size-3" />
                </Button>
              </span>
            );
          })}
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={onClearFilters}
            className="ms-auto text-muted-foreground hover:text-foreground"
          >
            <FormattedMessage {...messages.clearFilters} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** An icon tool with a tooltip; the wrapper span lets popover triggers keep their own render. */
function Tool({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
