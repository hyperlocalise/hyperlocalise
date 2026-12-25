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
import { CaretDownIcon, UserIcon } from "@phosphor-icons/react";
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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";

import { automationOwnerPickerMessages as messages } from "./automation-owner-picker.messages";

/** Someone who can own an automation. `name` is their email address when they have no name. */
export type AutomationOwner = { id: string; name: string; email: string };

/** Who an automation belongs to, and a list to give it to someone else. */
export function AutomationOwnerPicker({
  people,
  status,
  ownerId,
  ownerName,
  disabled = false,
  failure,
  onSave,
}: {
  /** The people who can own it. */
  people: readonly AutomationOwner[];
  /** Whether `people` are here. */
  status: "loading" | "failed" | "ready";
  ownerId: string | null;
  /** Shown when the owner isn't one of `people`. */
  ownerName?: string | null;
  disabled?: boolean;
  /** Shows that the owner was not changed. The place the picker is in renders its `notice`. */
  failure: FailureNoticeState;
  onSave: (ownerId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const saved = useDoneMark();
  const triggerLabel =
    people.find((person) => person.id === ownerId)?.name ??
    (ownerName?.trim() || intl.formatMessage(messages.unknownOwner));

  const save = useAction<string>({
    onStart: failure.clear,
    run: onSave,
    onDone: () => saved.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (_, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="link"
              disabled={disabled || save.isPending}
              tone="muted"
              weight="regular"
            />
          }
        >
          <UserIcon className="size-4" />
          <VisuallyHidden>
            <FormattedMessage {...messages.ownerLabel} />:{" "}
          </VisuallyHidden>
          {status === "loading" ? <Skeleton shape="round" height={3.5} width={20} /> : triggerLabel}
          <CaretDownIcon className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent align="start" padding="0" sideOffset={4}>
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
            <CommandList>
              <CommandGroup heading={intl.formatMessage(messages.ownersMenu)}>
                <CommandItems
                  items={people}
                  search={(person) => ({ label: person.name, keywords: [person.email] })}
                >
                  {(person) => (
                    <CommandItem
                      key={person.id}
                      value={person.id}
                      checked={ownerId === person.id}
                      onSelect={() => {
                        setOpen(false);
                        if (person.id === ownerId || save.isPending) {
                          return;
                        }
                        save.start(person.id);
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
                          {person.name}
                        </Text>
                        {person.name !== person.email ? (
                          <Text
                            tagName="span"
                            display="block"
                            lineClamp={1}
                            size="xsmall"
                            tone="subtle"
                          >
                            {person.email}
                          </Text>
                        ) : null}
                      </Text>
                    </CommandItem>
                  )}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>
              {status === "loading" ? (
                <FormattedMessage {...messages.loading} />
              ) : status === "failed" ? (
                <FormattedMessage {...messages.loadFailed} />
              ) : (
                <FormattedMessage {...messages.empty} />
              )}
            </CommandEmpty>
          </Command>
        </PopoverContent>
      </Popover>
      {saved.markAt()}
    </>
  );
}
