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
import { LanguageList } from "@/components/ui/language";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandLoading,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { jobComesAfterFieldMessages as messages } from "./job-comes-after-field.messages";

const NONE_VALUE = "__none__";

/** Another open task of the project, which this one can come after. */
export type EarlierTaskOption = { id: string; title: string | null; targetLocales: string[] };

/** What a manager needs to pick the earlier task. */
export type EarlierTaskPicker = {
  options: readonly EarlierTaskOption[];
  isLoading: boolean;
  disabled?: boolean;
  /** Called when the list opens or closes, so the tasks load only when needed. */
  onOpenChange: (open: boolean) => void;
  /** Called with another task, or null for none. */
  onChange: (jobId: string | null) => void;
};

/**
 * The task this one comes after, with a note while this task still waits for it. With `picker`,
 * a manager picks another open task of the project, or none, from a list.
 */
export function JobComesAfterField({
  earlierTask,
  waiting,
  renderLink,
  picker,
  done,
  notice,
}: {
  /** Null when the task comes after no other. */
  earlierTask: { id: string; title: string } | null;
  waiting: boolean;
  /** Left out when the reader can't open the earlier task. */
  renderLink?: (props: { className: string; children: ReactNode }) => ReactNode;
  picker?: EarlierTaskPicker;
  /** The `markAt()` of `useDoneMark`, once the earlier task is saved. */
  done?: ReactNode;
  /** Why the earlier task was not saved. */
  notice?: ReactNode;
}) {
  const intl = useIntl();

  return (
    <Rows tagName="span" data-testid="job-comes-after-field" spacing="0.5u" minWidth="0">
      <Row tagName="span" spacing="1u" alignY="center">
        {!earlierTask ? (
          <Text tagName="span" tone="subtle" size="inherit">
            {intl.formatMessage(messages.none)}
          </Text>
        ) : renderLink ? (
          renderLink({
            className: "truncate underline underline-offset-2",
            children: earlierTask.title,
          })
        ) : (
          <Text tagName="span" lineClamp={1} size="inherit">
            {earlierTask.title}
          </Text>
        )}
        {picker ? (
          <JobComesAfterPicker earlierTaskId={earlierTask?.id ?? null} {...picker} />
        ) : null}
        {done}
      </Row>
      {waiting && earlierTask ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          {intl.formatMessage(messages.waiting)}
        </Text>
      ) : null}
      {notice}
    </Rows>
  );
}

function optionLabel(option: EarlierTaskOption) {
  const title = option.title?.trim();
  return title ? title : option.id;
}

/** The list a manager picks the earlier task from: the project's open tasks, or none. */
function JobComesAfterPicker({
  earlierTaskId,
  options,
  isLoading,
  disabled,
  onOpenChange,
  onChange,
}: EarlierTaskPicker & { earlierTaskId: string | null }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
  };

  const choose = (nextId: string | null) => {
    changeOpen(false);
    if (nextId !== earlierTaskId) onChange(nextId);
  };

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        render={<Button type="button" size="xs" variant="ghost" disabled={disabled} />}
      >
        <VisuallyHidden>{intl.formatMessage(messages.pickerAria)} </VisuallyHidden>
        {earlierTaskId ? (
          <FormattedMessage {...messages.change} />
        ) : (
          <FormattedMessage {...messages.set} />
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        width="lg"
        padding="0"
        sideOffset={4}
        data-testid="job-comes-after-picker"
      >
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={NONE_VALUE}
                checked={earlierTaskId == null}
                onSelect={() => choose(null)}
              >
                {intl.formatMessage(messages.noneOption)}
              </CommandItem>
            </CommandGroup>
            {options.length > 0 ? (
              <>
                <CommandSeparator />
                <CommandGroup heading={intl.formatMessage(messages.tasksGroup)}>
                  <CommandItems
                    items={options}
                    search={(option) => ({
                      label: optionLabel(option),
                      keywords: option.targetLocales,
                    })}
                  >
                    {(option) => {
                      const label = optionLabel(option);
                      return (
                        <CommandItem
                          key={option.id}
                          value={option.id}
                          checked={earlierTaskId === option.id}
                          onSelect={() => choose(option.id)}
                        >
                          <Text
                            tagName="span"
                            minWidth="0"
                            flexSize="grow"
                            lineClamp={1}
                            size="inherit"
                          >
                            <Text tagName="span" display="block" lineClamp={1} size="inherit">
                              {label}
                            </Text>
                            {option.targetLocales.length > 0 ? (
                              <Text
                                tagName="span"
                                display="block"
                                lineClamp={1}
                                size="xsmall"
                                tone="subtle"
                              >
                                <LanguageList locales={option.targetLocales} show="code" />
                              </Text>
                            ) : null}
                          </Text>
                        </CommandItem>
                      );
                    }}
                  </CommandItems>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
          {isLoading ? (
            <CommandLoading label={<FormattedMessage {...messages.loading} />} />
          ) : (
            <CommandEmpty>
              <FormattedMessage {...messages.empty} />
            </CommandEmpty>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
