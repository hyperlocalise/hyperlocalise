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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FilterField, FilterSelectTrigger } from "@/components/ui/filter-field";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import type { MemoryLibraryFilters as Filters } from "../store/translation-memories-page-store";
import { memoryLibraryFiltersMessages as messages } from "./memory-library-filters.messages";
import { providerLabel } from "./memory-list";
import { translationMemoriesPageViewMessages as pageMessages } from "./translation-memories-page-view.messages";

type Option<T extends string> = { value: T; label: string };

function SelectFilter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <FilterField
      label={label}
      width="full"
      renderControl={(controlProps) => (
        <Select
          value={value}
          items={options}
          onValueChange={(next) => onChange(next ?? options[0]!.value)}
        >
          <FilterSelectTrigger {...controlProps}>
            <SelectValue />
          </FilterSelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

/** The filters of the library, for its popover. */
export function MemoryLibraryFilters({
  organizationSlug,
  filters,
  onChange,
  onClear,
  canClear,
  matchCount,
  projects,
  providerKinds,
  live,
}: {
  organizationSlug: string;
  filters: Filters;
  onChange: (changes: Partial<Filters>) => void;
  onClear: () => void;
  canClear: boolean;
  /** Left out while it is not known. */
  matchCount: number | undefined;
  projects: readonly { id: string; name: string }[];
  /** The providers that manage memories here. */
  providerKinds: readonly string[];
  /** The memories of the TMS are read from it, so they have no sync state. */
  live: boolean;
}) {
  const intl = useIntl();
  const showProviderFilters = providerKinds.length > 0 && filters.sourceFilter !== "native";

  return (
    <Box display="grid" spacing="1.5u">
      {projects.length > 0 ? (
        <SelectFilter
          label={intl.formatMessage(messages.projectLabel)}
          value={filters.projectFilter}
          options={[
            { value: "all", label: intl.formatMessage(pageMessages.projectAll) },
            ...projects.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onChange={(projectFilter) => onChange({ projectFilter })}
        />
      ) : null}
      {live ? (
        <TmsLiveProjectPicker
          organizationSlug={organizationSlug}
          value={filters.tmsProjectFilter}
          onValueChange={(tmsProjectFilter) => onChange({ tmsProjectFilter })}
          allowAll
        />
      ) : null}
      {showProviderFilters ? (
        <SelectFilter
          label={intl.formatMessage(pageMessages.providerLabel)}
          value={filters.providerFilter}
          options={[
            { value: "all", label: intl.formatMessage(pageMessages.providerAll) },
            ...providerKinds.map((kind) => ({ value: kind, label: providerLabel(kind) })),
          ]}
          onChange={(providerFilter) => onChange({ providerFilter })}
        />
      ) : null}
      {showProviderFilters && !live ? (
        <SelectFilter
          label={intl.formatMessage(pageMessages.syncLabel)}
          value={filters.syncFilter}
          options={[
            { value: "all", label: intl.formatMessage(pageMessages.syncAll) },
            { value: "synced", label: intl.formatMessage(pageMessages.syncSynced) },
            { value: "stale", label: intl.formatMessage(pageMessages.syncStale) },
            { value: "syncing", label: intl.formatMessage(pageMessages.syncSyncing) },
            { value: "error", label: intl.formatMessage(pageMessages.syncError) },
          ]}
          onChange={(syncFilter) => onChange({ syncFilter })}
        />
      ) : null}
      <SelectFilter
        label={intl.formatMessage(messages.accessLabel)}
        value={filters.accessFilter}
        options={[
          { value: "all", label: intl.formatMessage(messages.accessAll) },
          { value: "edit", label: intl.formatMessage(messages.accessEdit) },
          { value: "view", label: intl.formatMessage(messages.accessView) },
        ]}
        onChange={(accessFilter) => onChange({ accessFilter })}
      />
      <Label>
        <Switch
          size="sm"
          checked={filters.draftsOnly}
          onCheckedChange={(draftsOnly) => onChange({ draftsOnly })}
        />
        <FormattedMessage {...messages.draftsOnly} />
      </Label>
      <Row spacing="1u" alignY="center" align="spaceBetween">
        <Text tagName="span" size="small" tone="subtle" role="status">
          {matchCount === undefined ? null : (
            <FormattedMessage {...messages.matchCount} values={{ count: matchCount }} />
          )}
        </Text>
        {canClear ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <FormattedMessage {...pageMessages.clearFilters} />
          </Button>
        ) : null}
      </Row>
    </Box>
  );
}
