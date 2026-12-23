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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { CaretDownIcon, FileIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/primitives/cn";

import { issueSourcePathPickerMessages as messages } from "./issue-source-path-picker.messages";
import { buildIssueSourcePathOptions } from "./issue-source-path-options";
import { useIssueSourceFilesQuery } from "./use-issue-source-files";

const CLEAR_SOURCE_PATH_VALUE = "__clear_source_path__";

export function IssueSourcePathPicker({
  organizationSlug,
  projectId,
  value,
  emptyValue,
  disabled = false,
  triggerClassName,
  onChange,
}: {
  organizationSlug: string;
  projectId: string;
  value: string | null;
  emptyValue: string;
  disabled?: boolean;
  triggerClassName?: string;
  onChange: (sourcePath: string | null) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const filesQuery = useIssueSourceFilesQuery({
    organizationSlug,
    projectId,
  });
  const options = buildIssueSourcePathOptions(filesQuery.data ?? [], value);
  const linked = Boolean(value?.trim());
  const triggerLabel = value?.trim() ? value : emptyValue;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            aria-label={`${intl.formatMessage(messages.triggerAria)}: ${triggerLabel}`}
            className={cn("justify-between gap-2 font-normal", triggerClassName)}
          />
        }
      >
        <Row tagName="span" spacing="1u" alignY="center" minWidth="0">
          <FileIcon aria-hidden className="size-3.5 shrink-0 text-subtle-foreground" />
          {/* The name tells files apart in a slim panel. The list and the label have the path. */}
          <Text
            tagName="span"
            minWidth="0"
            lineClamp={1}
            alignment="start"
            size="inherit"
            tone={linked ? undefined : "subtle"}
          >
            {linked ? triggerLabel.split("/").at(-1) : triggerLabel}
          </Text>
        </Row>
        <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" padding="0" sideOffset={4}>
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={CLEAR_SOURCE_PATH_VALUE}
                checked={!value?.trim()}
                onSelect={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                <FormattedMessage {...messages.clear} />
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            {filesQuery.isError ? null : (
              <CommandGroup heading={intl.formatMessage(messages.filesGroup)}>
                <CommandItems
                  items={options}
                  search={(file) => ({ label: file.filename, keywords: [file.sourcePath] })}
                >
                  {(file) => (
                    <CommandItem
                      key={file.sourcePath}
                      value={file.sourcePath}
                      checked={value === file.sourcePath}
                      onSelect={() => {
                        onChange(file.sourcePath);
                        setOpen(false);
                      }}
                    >
                      <Text
                        tagName="span"
                        minWidth="0"
                        flexSize="grow"
                        lineClamp={1}
                        size="inherit"
                      >
                        <Text tagName="span" display="block" lineClamp={1} size="inherit">
                          {file.filename}
                        </Text>
                        {file.filename !== file.sourcePath ? (
                          <Text
                            tagName="span"
                            display="block"
                            lineClamp={1}
                            font="mono"
                            size="xsmall"
                            tone="subtle"
                          >
                            {file.sourcePath}
                          </Text>
                        ) : null}
                      </Text>
                    </CommandItem>
                  )}
                </CommandItems>
              </CommandGroup>
            )}
          </CommandList>
          {filesQuery.isError ? (
            <Box paddingX="1.5u" paddingY="0.5u">
              <LoadError
                size="compact"
                title={<FormattedMessage {...messages.loadError} />}
                onRetry={() => void filesQuery.refetch()}
                frame="none"
              />
            </Box>
          ) : (
            <CommandEmpty>
              {filesQuery.isLoading ? (
                <FormattedMessage {...messages.loading} />
              ) : (
                <FormattedMessage {...messages.empty} />
              )}
            </CommandEmpty>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
