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
import { ListBulletsIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import { LIST_BLOCK_DEFAULT_LIMIT } from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import type { UpstreamList } from "@/lib/visual-workflows/editor/visual-workflow-upstream-lists";

import { workflowListBlockMessages as messages } from "./workflow-list-block.messages";

/**
 * The button on a message that puts in a list block: a menu of the lists earlier steps give,
 * each with the fields of its items. Picking a field puts in a block that prints it on one line
 * for each item.
 */
export function WorkflowInsertListButton({
  label,
  lists,
  stepTitle,
  onInsert,
  onPoint,
  className,
}: {
  /** The setting the list goes into, for the button's accessible name. */
  label: string;
  lists: readonly UpstreamList[];
  stepTitle: (nodeId: string) => string;
  onInsert: (list: UpstreamList, itemField: string) => void;
  /** Called with the step a list under the pointer comes from, and with null when it leaves. */
  onPoint?: (nodeId: string | null) => void;
  className?: string;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const needle = search.trim().toLowerCase();
  const groups = lists.flatMap((list) => {
    const heading = intl.formatMessage(messages.listHeading, {
      step: stepTitle(list.nodeId),
      list: list.path,
    });
    const fields = list.itemFields.filter(
      (field) => !needle || `${heading} ${field}`.toLowerCase().includes(needle),
    );
    return fields.length > 0 ? [{ list, heading, fields }] : [];
  });

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className={cn("text-muted-foreground", className)}
                  aria-label={intl.formatMessage(messages.insertList, { label })}
                />
              }
            />
          }
        >
          <ListBulletsIcon />
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.insertListTitle)}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" width="lg" padding="0" spacing="0" sideOffset={4}>
        <Command filter={false} query={search} onQueryChange={setSearch}>
          <CommandInput placeholder={intl.formatMessage(messages.insertListSearch)} />
          <CommandList>
            {groups.map((group) => (
              <CommandGroup key={`${group.list.nodeId}.${group.list.path}`} heading={group.heading}>
                {group.fields.map((field) => (
                  <CommandItem
                    key={field}
                    value={`${group.list.nodeId}.${group.list.path}.${field}`}
                    onSelect={() => {
                      setOpen(false);
                      setSearch("");
                      onInsert(group.list, field);
                    }}
                    onMouseEnter={() => onPoint?.(group.list.nodeId)}
                    onMouseLeave={() => onPoint?.(null)}
                  >
                    <Text tagName="span" minWidth="0" lineClamp={1} font="mono" size="xsmall">
                      {field}
                    </Text>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...messages.insertListEmpty} />
          </CommandEmpty>
        </Command>
        <Box
          tagName="p"
          border="top"
          paddingX="1.5u"
          paddingY="1u"
          textSize="xsmall"
          textTone="subtle"
        >
          <FormattedMessage
            {...messages.insertListHelp}
            values={{ limit: LIST_BLOCK_DEFAULT_LIMIT }}
          />
        </Box>
      </PopoverContent>
    </Popover>
  );
}
