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
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PlusIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { issuePropertyControlClassName } from "./issue-property-control";
import { relationshipKindLabel } from "./issue-relationship-kind";
import { issueRelationshipPickerMessages as messages } from "./issue-relationship-picker.messages";
import { IssueStatusIcon } from "./issue-status-icon";
import type { IssueRelationshipRequestKind } from "./use-issue-relationship-mutations";
import { useIssueRelationshipSearch } from "./use-issue-relationship-search";

const DEFAULT_KIND: IssueRelationshipRequestKind = "related";

const RELATIONSHIP_KINDS: IssueRelationshipRequestKind[] = [
  "related",
  "blocks",
  "blocked_by",
  "duplicate_of",
];

export function IssueRelationshipPicker({
  organizationSlug,
  excludeIssueId,
  disabled = false,
  onSelect,
}: {
  organizationSlug: string;
  excludeIssueId: string;
  disabled?: boolean;
  onSelect: (input: { relatedIssueId: string; kind: IssueRelationshipRequestKind }) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<IssueRelationshipRequestKind>(DEFAULT_KIND);
  const [query, setQuery] = useState("");

  const kindItems = useMemo(
    () => RELATIONSHIP_KINDS.map((value) => ({ value, label: relationshipKindLabel(intl, value) })),
    [intl],
  );

  const searchQuery = useIssueRelationshipSearch({
    organizationSlug,
    excludeIssueId,
    query,
    enabled: open,
  });
  const results = searchQuery.data ?? [];

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setKind(DEFAULT_KIND);
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            tone="muted"
            disabled={disabled}
            className={issuePropertyControlClassName}
          />
        }
      >
        <Row tagName="span" spacing="1u" alignY="center" width="auto">
          <PlusIcon aria-hidden className="size-3.5" />
          <FormattedMessage {...messages.addButton} />
        </Row>
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" padding="0" sideOffset={4}>
        <Box border="bottom" padding="1u">
          <Select
            value={kind}
            items={kindItems}
            onValueChange={(value) => setKind(value as IssueRelationshipRequestKind)}
          >
            <SelectTrigger
              aria-label={intl.formatMessage(messages.kindLabel)}
              size="sm"
              width="full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Box>
        <Command filter={false} query={query} onQueryChange={setQuery}>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              {results.map((issue) => (
                <CommandItem
                  key={issue.issueId}
                  value={issue.issueId}
                  onSelect={() => {
                    onSelect({ relatedIssueId: issue.issueId, kind });
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <IssueStatusIcon status={issue.status} />
                  <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                    {issue.title}
                  </Text>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            {searchQuery.isFetching ? (
              <FormattedMessage {...messages.loading} />
            ) : (
              <FormattedMessage {...messages.empty} />
            )}
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
