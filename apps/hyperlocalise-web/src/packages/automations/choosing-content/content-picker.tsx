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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { withSelectedItems, type ContentItem } from "./content-item";

/** Chooses any number of items from a list with a search field. No choice means all of them. */
export function ContentPicker({
  id,
  label,
  hint,
  disabled,
  loading,
  loadError,
  items: listed,
  selectedIds,
  emptyLabel,
  onToggle,
}: {
  id: string;
  label: string;
  hint: string;
  disabled?: boolean;
  loading: boolean;
  /** Shown in place of the picker when the list couldn't be loaded. */
  loadError?: ReactNode;
  items: ContentItem[];
  selectedIds: string[];
  /** Says that nothing is chosen, so everything is translated. */
  emptyLabel: string;
  onToggle: (id: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const items = withSelectedItems(listed, selectedIds);
  const selectedNames = items
    .filter((item) => selectedIds.includes(item.id))
    .map((item) => item.name);
  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      {loading ? (
        <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
          <Spinner />
          <FormattedMessage {...messages.loadingLibrary} />
        </Row>
      ) : loadError ? (
        <Text size="small" tone="critical">
          {loadError}
        </Text>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                disabled={disabled || items.length === 0}
                width="full"
                align="between"
                weight="regular"
                id={id}
              />
            }
          >
            <Text tagName="span" lineClamp={1} alignment="start" size="inherit">
              {selectedNames.length > 0
                ? intl.formatList(selectedNames, { type: "unit" })
                : emptyLabel}
            </Text>
          </PopoverTrigger>
          <PopoverContent align="start" width="anchor" padding="0">
            <Command>
              <CommandInput placeholder={intl.formatMessage(messages.search)} />
              <CommandList aria-label={label} aria-multiselectable={true}>
                <CommandGroup>
                  <CommandItems
                    items={items}
                    search={(item) => ({ label: item.name, keywords: [item.id] })}
                  >
                    {(item) => {
                      const checked = selectedIds.includes(item.id);
                      return (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          checked={checked}
                          onSelect={() => onToggle(item.id)}
                        >
                          <Text tagName="span" lineClamp={1} size="inherit">
                            {item.name}
                          </Text>
                        </CommandItem>
                      );
                    }}
                  </CommandItems>
                </CommandGroup>
              </CommandList>
              <CommandEmpty>
                <FormattedMessage {...messages.noItemsFound} />
              </CommandEmpty>
            </Command>
          </PopoverContent>
        </Popover>
      )}
      <Text size="small" tone="subtle">
        {hint}
      </Text>
    </Rows>
  );
}
