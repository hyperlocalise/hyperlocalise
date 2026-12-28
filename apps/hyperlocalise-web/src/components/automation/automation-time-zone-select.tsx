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
import { CaretUpDownIcon } from "@phosphor-icons/react";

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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  filterAutomationTimeZoneGroups,
  formatAutomationTimeZoneLabel,
  groupAutomationTimeZones,
  listAutomationTimeZones,
} from "@/lib/agents/automation-time-zones";

import { automationTimeZoneSelectMessages } from "./automation-time-zone-select.messages";

export function AutomationTimeZoneSelect({
  value,
  onValueChange,
  disabled,
  id,
  size = "default",
  width,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  size?: "sm" | "default";
  width?: "full" | "shrink";
  "aria-label"?: string;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const groups = useMemo(() => groupAutomationTimeZones(listAutomationTimeZones(value)), [value]);
  const visibleGroups = useMemo(
    () => filterAutomationTimeZoneGroups(groups, search),
    [groups, search],
  );
  const selectedLabel = formatAutomationTimeZoneLabel(value);
  const searchPlaceholder = intl.formatMessage(automationTimeZoneSelectMessages.searchPlaceholder);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearch("");
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            id={id}
            variant="field"
            size={size}
            disabled={disabled}
            aria-label={ariaLabel ? `${ariaLabel}: ${selectedLabel}` : undefined}
            aria-expanded={open}
            aria-haspopup="listbox"
            width={width}
          />
        }
      >
        <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
          {selectedLabel}
        </Text>
        <CaretUpDownIcon data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent align="start" padding="0" sideOffset={4}>
        <Command filter={false} query={search} onQueryChange={setSearch}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            {visibleGroups.map((group) => (
              <CommandGroup key={group.id} heading={group.id === "UTC" ? undefined : group.id}>
                {group.zones.map((zone) => (
                  <CommandItem
                    key={zone}
                    value={zone}
                    checked={value === zone}
                    onSelect={() => {
                      onValueChange(zone);
                      setOpen(false);
                      setSearch("");
                    }}
                  >
                    {formatAutomationTimeZoneLabel(zone)}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...automationTimeZoneSelectMessages.empty} />
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
