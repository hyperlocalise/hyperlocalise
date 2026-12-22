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
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useQuery } from "@tanstack/react-query";

import { fetchProjectFileContentEditorLabels } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  EMPTY_ADVANCED_QUEUE_FILTER,
  advancedQueueFilterSupportsLabels,
  advancedQueueFilterSupportsPartialStatuses,
  advancedQueueFilterSupportsScreenshots,
  advancedQueueFilterSupportsUnreviewedScreenshots,
  browserTimeZone,
  compactAdvancedQueueFilter,
  contentEditorAdvancedQueueFilterLabelLimit,
  hasInvalidAdvancedQueueFilterDateRange,
  isCatQueueFilterEmpty,
  nextAdvancedQueueFilterLabelIds,
  type ContentEditorAdvancedQueueFilter,
  type ContentEditorCatLabel,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { contentEditorAdvancedFilterMessages as messages } from "./content-editor-advanced-filter.messages";
import { ArrowCounterClockwiseIcon, CheckIcon } from "@phosphor-icons/react";

const noneValue = "__none__";

function FilterSelect({
  id,
  value,
  onValueChange,
  placeholder,
  items,
}: {
  id: string;
  value?: string;
  onValueChange: (value: string | undefined) => void;
  placeholder: string;
  items: { value: string; label: string }[];
}) {
  return (
    <Select
      value={value ?? noneValue}
      onValueChange={(next) => onValueChange(!next || next === noneValue ? undefined : next)}
      // Lets the trigger show the chosen option's wording instead of its value.
      items={[{ value: noneValue, label: placeholder }, ...items]}
    >
      <SelectTrigger id={id} size="sm" className="w-full min-w-0">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={noneValue}>{placeholder}</SelectItem>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DateRangeFields({
  fromId,
  toId,
  from,
  to,
  invalid = false,
  fromLabel,
  toLabel,
  onFromChange,
  onToChange,
}: {
  fromId: string;
  toId: string;
  from?: string;
  to?: string;
  invalid?: boolean;
  fromLabel: string;
  toLabel: string;
  onFromChange: (value: string | undefined) => void;
  onToChange: (value: string | undefined) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
      <Input
        id={fromId}
        type="date"
        value={from ?? ""}
        aria-label={fromLabel}
        aria-invalid={invalid || undefined}
        onChange={(event) => onFromChange(event.target.value || undefined)}
        numeric="tabular"
        size="sm"
        className="min-w-0 sm:flex-1 [@media(pointer:coarse)]:text-base"
      />
      <span className="hidden shrink-0 text-muted-foreground sm:inline" aria-hidden>
        –
      </span>
      <Input
        id={toId}
        type="date"
        value={to ?? ""}
        aria-label={toLabel}
        aria-invalid={invalid || undefined}
        onChange={(event) => onToChange(event.target.value || undefined)}
        numeric="tabular"
        size="sm"
        className="min-w-0 sm:flex-1 [@media(pointer:coarse)]:text-base"
      />
    </div>
  );
}

function LabelMultiSelect({
  labels,
  isLoading = false,
  selectedIds,
  onChange,
  placeholder,
}: {
  labels: ContentEditorCatLabel[];
  isLoading?: boolean;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
}) {
  const intl = useIntl();
  const selected = new Set(selectedIds);
  const atLimit = selectedIds.length >= contentEditorAdvancedQueueFilterLabelLimit;
  const summary =
    selectedIds.length === 0
      ? placeholder
      : intl.formatMessage(messages.labelsCount, { count: selectedIds.length });

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            width="full"
            align="start"
            className="min-w-0 font-normal tabular-nums"
            aria-label={intl.formatMessage(messages.selectLabels)}
            title={summary}
          />
        }
      >
        <span className="min-w-0 truncate">{summary}</span>
      </PopoverTrigger>
      <PopoverContent align="start" width="sm" padding="1u">
        <div className="flex max-h-56 flex-col gap-1 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <div className="flex flex-col gap-1" aria-busy="true">
              <div className="h-8 w-full rounded-md bg-muted/60" />
              <div className="h-8 w-5/6 rounded-md bg-muted/60" />
              <div className="h-8 w-2/3 rounded-md bg-muted/60" />
            </div>
          ) : labels.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              <FormattedMessage {...messages.noLabels} />
            </p>
          ) : (
            labels.map((label) => {
              const checked = selected.has(label.id);
              return (
                <label
                  key={label.id}
                  className="flex min-w-0 cursor-pointer touch-manipulation items-center gap-2 rounded-md px-2 py-2 text-sm select-none active:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [@media(pointer:fine)]:py-1.5"
                >
                  <Checkbox
                    className="shrink-0"
                    checked={checked}
                    disabled={!checked && atLimit}
                    onCheckedChange={(next) => {
                      onChange(
                        nextAdvancedQueueFilterLabelIds(selectedIds, label.id, next === true),
                      );
                    }}
                  />
                  <span className="min-w-0 truncate" title={label.title}>
                    {label.title}
                  </span>
                </label>
              );
            })
          )}
        </div>
        {atLimit ? (
          <p className="px-2 pt-2 text-xs text-muted-foreground tabular-nums">
            <FormattedMessage
              {...messages.labelSelectionLimit}
              values={{ count: contentEditorAdvancedQueueFilterLabelLimit }}
            />
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function FilterRow({
  label,
  htmlFor,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:items-center sm:gap-3">
      <Label htmlFor={htmlFor} className="min-w-0 text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ContentEditorAdvancedQueueFilterDialog({
  open,
  onOpenChange,
  value,
  onApply,
  providerKind,
  organizationSlug,
  projectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value?: ContentEditorAdvancedQueueFilter;
  onApply: (filter: ContentEditorAdvancedQueueFilter | undefined) => void;
  providerKind?: string | null;
  organizationSlug?: string;
  projectId?: string;
}) {
  const { taskScoped } = useContentEditorTaskScope();
  const intl = useIntl();
  const [draft, setDraft] = useState<ContentEditorAdvancedQueueFilter>(
    value ?? EMPTY_ADVANCED_QUEUE_FILTER,
  );
  const showLabels = advancedQueueFilterSupportsLabels(providerKind);
  const showScreenshots = advancedQueueFilterSupportsScreenshots(providerKind);
  const showUnreviewedScreenshots = advancedQueueFilterSupportsUnreviewedScreenshots(providerKind);
  const showPartial = advancedQueueFilterSupportsPartialStatuses(providerKind);
  const selectPlaceholder = intl.formatMessage(messages.selectPlaceholder);
  const invalidDateRange = hasInvalidAdvancedQueueFilterDateRange(draft);
  const addedRangeInvalid = Boolean(
    draft.addedFrom && draft.addedTo && draft.addedTo < draft.addedFrom,
  );
  const updatedRangeInvalid = Boolean(
    draft.updatedFrom && draft.updatedTo && draft.updatedTo < draft.updatedFrom,
  );
  const hasAnyFilter = !isCatQueueFilterEmpty(draft) || !isCatQueueFilterEmpty(value);
  const timeZone = useMemo(() => browserTimeZone(), []);
  const labelsQuery = useQuery({
    queryKey: ["content-editor-cat-labels", organizationSlug, projectId],
    queryFn: () =>
      fetchProjectFileContentEditorLabels({
        organizationSlug: organizationSlug!,
        projectId: projectId!,
        intl,
      }),
    enabled: open && showLabels && !taskScoped && Boolean(organizationSlug && projectId),
    staleTime: 60_000,
  });
  const labels = labelsQuery.data ?? [];

  useEffect(() => {
    if (open) {
      setDraft(value ?? EMPTY_ADVANCED_QUEUE_FILTER);
    }
  }, [open, value]);

  const translationStatusItems = useMemo(() => {
    const items = [
      { value: "translated", label: intl.formatMessage(messages.translated) },
      { value: "untranslated", label: intl.formatMessage(messages.untranslated) },
    ];
    if (showPartial) {
      items.splice(1, 0, {
        value: "partially_translated",
        label: intl.formatMessage(messages.partiallyTranslated),
      });
    }
    return items;
  }, [intl, showPartial]);

  const approvalStatusItems = useMemo(() => {
    const items = [
      { value: "approved", label: intl.formatMessage(messages.approved) },
      { value: "not_approved", label: intl.formatMessage(messages.notApproved) },
    ];
    if (showPartial) {
      items.push({
        value: "partially_approved",
        label: intl.formatMessage(messages.partiallyApproved),
      });
    }
    return items;
  }, [intl, showPartial]);

  const presenceItems = [
    { value: "with", label: intl.formatMessage(messages.with) },
    { value: "without", label: intl.formatMessage(messages.without) },
  ];
  const screenshotItems = showUnreviewedScreenshots
    ? [
        { value: "with", label: intl.formatMessage(messages.screenshotsWith) },
        { value: "without", label: intl.formatMessage(messages.screenshotsWithout) },
        { value: "auto_only", label: intl.formatMessage(messages.screenshotsAutoOnly) },
      ]
    : presenceItems;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        scroll="content"
        className="overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom,0px))] [scrollbar-gutter:stable] sm:pb-4"
      >
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
        </DialogHeader>

        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (invalidDateRange) {
              return;
            }
            const compacted = compactAdvancedQueueFilter(draft);
            onApply(Object.keys(compacted).length > 0 ? compacted : undefined);
            onOpenChange(false);
          }}
        >
          <div className="flex flex-col gap-4">
            <p className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
              <FormattedMessage {...messages.stringsSection} />
            </p>

            <FilterRow
              label={<FormattedMessage {...messages.stringsAdded} />}
              htmlFor="cat-added-from"
            >
              <DateRangeFields
                fromId="cat-added-from"
                toId="cat-added-to"
                from={draft.addedFrom}
                to={draft.addedTo}
                invalid={addedRangeInvalid}
                fromLabel={intl.formatMessage(messages.dateFrom)}
                toLabel={intl.formatMessage(messages.dateTo)}
                onFromChange={(addedFrom) => setDraft((current) => ({ ...current, addedFrom }))}
                onToChange={(addedTo) => setDraft((current) => ({ ...current, addedTo }))}
              />
            </FilterRow>

            <FilterRow
              label={<FormattedMessage {...messages.stringsUpdated} />}
              htmlFor="cat-updated-from"
            >
              <DateRangeFields
                fromId="cat-updated-from"
                toId="cat-updated-to"
                from={draft.updatedFrom}
                to={draft.updatedTo}
                invalid={updatedRangeInvalid}
                fromLabel={intl.formatMessage(messages.dateFrom)}
                toLabel={intl.formatMessage(messages.dateTo)}
                onFromChange={(updatedFrom) => setDraft((current) => ({ ...current, updatedFrom }))}
                onToChange={(updatedTo) => setDraft((current) => ({ ...current, updatedTo }))}
              />
            </FilterRow>

            <div className="flex flex-col gap-1.5">
              <div className="min-h-4">
                {invalidDateRange ? (
                  <p role="alert" className="text-xs leading-4 text-destructive">
                    <FormattedMessage {...messages.dateRangeInvalid} />
                  </p>
                ) : null}
              </div>
              {timeZone && providerKind !== "crowdin" ? (
                <p className="text-xs leading-4 break-words text-muted-foreground">
                  <FormattedMessage {...messages.timeZoneHint} values={{ timeZone }} />
                </p>
              ) : null}
            </div>

            {showLabels ? (
              <>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:items-center sm:gap-3">
                  <Select
                    value={draft.includeLabelMode ?? "include_all"}
                    items={[
                      { value: "include_all", label: intl.formatMessage(messages.includeAll) },
                      { value: "include_any", label: intl.formatMessage(messages.includeAny) },
                    ]}
                    onValueChange={(includeLabelMode) =>
                      setDraft((current) => ({
                        ...current,
                        includeLabelMode: includeLabelMode as "include_all" | "include_any",
                      }))
                    }
                  >
                    <SelectTrigger size="sm" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="include_all">
                        <FormattedMessage {...messages.includeAll} />
                      </SelectItem>
                      <SelectItem value="include_any">
                        <FormattedMessage {...messages.includeAny} />
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <LabelMultiSelect
                    labels={labels}
                    isLoading={labelsQuery.isLoading}
                    selectedIds={draft.includeLabelIds ?? []}
                    onChange={(includeLabelIds) =>
                      setDraft((current) => ({ ...current, includeLabelIds }))
                    }
                    placeholder={selectPlaceholder}
                  />
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:items-center sm:gap-3">
                  <Select
                    value={draft.excludeLabelMode ?? "exclude_all"}
                    items={[
                      { value: "exclude_all", label: intl.formatMessage(messages.excludeAll) },
                      { value: "exclude_any", label: intl.formatMessage(messages.excludeAny) },
                    ]}
                    onValueChange={(excludeLabelMode) =>
                      setDraft((current) => ({
                        ...current,
                        excludeLabelMode: excludeLabelMode as "exclude_all" | "exclude_any",
                      }))
                    }
                  >
                    <SelectTrigger size="sm" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exclude_all">
                        <FormattedMessage {...messages.excludeAll} />
                      </SelectItem>
                      <SelectItem value="exclude_any">
                        <FormattedMessage {...messages.excludeAny} />
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <LabelMultiSelect
                    labels={labels}
                    isLoading={labelsQuery.isLoading}
                    selectedIds={draft.excludeLabelIds ?? []}
                    onChange={(excludeLabelIds) =>
                      setDraft((current) => ({ ...current, excludeLabelIds }))
                    }
                    placeholder={selectPlaceholder}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="cat-without-labels"
                    checked={draft.withoutLabels === true}
                    onCheckedChange={(next) =>
                      setDraft((current) => ({
                        ...current,
                        withoutLabels: next === true ? true : undefined,
                      }))
                    }
                  />
                  <Label htmlFor="cat-without-labels" className="text-xs font-medium">
                    <FormattedMessage {...messages.withoutLabels} />
                  </Label>
                </div>
              </>
            ) : null}

            <FilterRow
              label={<FormattedMessage {...messages.stringType} />}
              htmlFor="cat-string-type"
            >
              <FilterSelect
                id="cat-string-type"
                value={draft.stringType}
                onValueChange={(stringType) =>
                  setDraft((current) => ({
                    ...current,
                    stringType: stringType as ContentEditorAdvancedQueueFilter["stringType"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={[
                  { value: "plain", label: intl.formatMessage(messages.typePlain) },
                  { value: "plural", label: intl.formatMessage(messages.typePlural) },
                  { value: "icu", label: intl.formatMessage(messages.typeIcu) },
                  { value: "asset", label: intl.formatMessage(messages.typeAsset) },
                ]}
              />
            </FilterRow>

            <FilterRow
              label={<FormattedMessage {...messages.translationStatus} />}
              htmlFor="cat-translation-status"
            >
              <FilterSelect
                id="cat-translation-status"
                value={draft.translationStatus}
                onValueChange={(translationStatus) =>
                  setDraft((current) => ({
                    ...current,
                    translationStatus:
                      translationStatus as ContentEditorAdvancedQueueFilter["translationStatus"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={translationStatusItems}
              />
            </FilterRow>

            <FilterRow
              label={<FormattedMessage {...messages.approvalStatus} />}
              htmlFor="cat-approval-status"
            >
              <FilterSelect
                id="cat-approval-status"
                value={draft.approvalStatus}
                onValueChange={(approvalStatus) =>
                  setDraft((current) => ({
                    ...current,
                    approvalStatus:
                      approvalStatus as ContentEditorAdvancedQueueFilter["approvalStatus"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={approvalStatusItems}
              />
            </FilterRow>

            <FilterRow label={<FormattedMessage {...messages.qaIssues} />} htmlFor="cat-qa-issues">
              <FilterSelect
                id="cat-qa-issues"
                value={draft.qaIssues}
                onValueChange={(qaIssues) =>
                  setDraft((current) => ({
                    ...current,
                    qaIssues: qaIssues as ContentEditorAdvancedQueueFilter["qaIssues"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={presenceItems}
              />
            </FilterRow>

            <FilterRow label={<FormattedMessage {...messages.comments} />} htmlFor="cat-comments">
              <FilterSelect
                id="cat-comments"
                value={draft.comments}
                onValueChange={(comments) =>
                  setDraft((current) => ({
                    ...current,
                    comments: comments as ContentEditorAdvancedQueueFilter["comments"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={presenceItems}
              />
            </FilterRow>

            {showScreenshots ? (
              <FilterRow
                label={<FormattedMessage {...messages.screenshots} />}
                htmlFor="cat-screenshots"
              >
                <FilterSelect
                  id="cat-screenshots"
                  value={draft.screenshots}
                  onValueChange={(screenshots) =>
                    setDraft((current) => ({
                      ...current,
                      screenshots: screenshots as ContentEditorAdvancedQueueFilter["screenshots"],
                    }))
                  }
                  placeholder={selectPlaceholder}
                  items={screenshotItems}
                />
              </FilterRow>
            ) : null}

            <FilterRow
              label={<FormattedMessage {...messages.visibility} />}
              htmlFor="cat-visibility"
            >
              <FilterSelect
                id="cat-visibility"
                value={draft.visibility}
                onValueChange={(visibility) =>
                  setDraft((current) => ({
                    ...current,
                    visibility: visibility as ContentEditorAdvancedQueueFilter["visibility"],
                  }))
                }
                placeholder={selectPlaceholder}
                items={[
                  { value: "visible", label: intl.formatMessage(messages.visible) },
                  { value: "hidden", label: intl.formatMessage(messages.hidden) },
                ]}
              />
            </FilterRow>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="sm:me-auto"
              disabled={!hasAnyFilter}
              onClick={() => {
                // Reset clears the filter at once, as the quick filters do.
                setDraft(EMPTY_ADVANCED_QUEUE_FILTER);
                onApply(undefined);
                onOpenChange(false);
              }}
            >
              <ArrowCounterClockwiseIcon data-icon="inline-start" />
              <FormattedMessage {...messages.reset} />
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={invalidDateRange}>
              <CheckIcon data-icon="inline-start" />
              <FormattedMessage {...messages.apply} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
