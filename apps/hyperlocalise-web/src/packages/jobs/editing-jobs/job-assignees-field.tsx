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
import { CaretDownIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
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
  CommandSeparator,
} from "@/components/ui/command";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/primitives/cn";

import { getAssigneeOverflowParts } from "./job-assignee-overflow";
import { JobAssigneeOverflowLabel } from "./job-assignee-overflow-label";
import { jobAssigneesFieldMessages as messages } from "./job-assignees-field.messages";

/** A member of the project in the connected TMS. */
export type JobAssigneeOption = {
  externalUserId: string;
  username: string;
  displayName?: string | null;
  role?: string | null;
};

function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

/** The people a job in a connected TMS is given to. Each pick saves at once. */
export function JobAssigneesField({
  members,
  isLoading = false,
  selectedIds,
  selectedNames,
  disabled = false,
  onSave,
}: {
  /** Left out until the list has loaded, and when it can't be. */
  members?: readonly JobAssigneeOption[];
  isLoading?: boolean;
  selectedIds: string[];
  /** The TMS's own names for `selectedIds`, in the same order. */
  selectedNames: string[];
  disabled?: boolean;
  /** The message of an error it throws is shown as the reason. */
  onSave: (externalUserIds: string[]) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [open, setOpen] = useState(false);
  const [draftSelectedIds, setDraftSelectedIds] = useState(selectedIds);
  const draftSelectedIdsRef = useRef(selectedIds);
  const selectedIdsRef = useRef(selectedIds);
  const saveInFlightRef = useRef(false);
  const queuedSelectedIdsRef = useRef<string[] | null>(null);
  selectedIdsRef.current = selectedIds;

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      done.show(intl.formatMessage(doneMarkMessages.saved));
      settle(false);
    },
    onFail: (_, error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
      settle(true);
    },
  });

  useEffect(() => {
    if (!saveInFlightRef.current && queuedSelectedIdsRef.current == null) {
      draftSelectedIdsRef.current = selectedIds;
      setDraftSelectedIds(selectedIds);
    }
  }, [selectedIds]);

  // A pick made while another one saves waits for it, and only the last of those is saved.
  const persist = (next: string[]) => {
    draftSelectedIdsRef.current = next;
    setDraftSelectedIds(next);
    if (saveInFlightRef.current) {
      queuedSelectedIdsRef.current = next;
      return;
    }
    saveInFlightRef.current = true;
    save.start(next);
  };

  const settle = (failed: boolean) => {
    saveInFlightRef.current = false;
    const queued = queuedSelectedIdsRef.current;
    queuedSelectedIdsRef.current = null;
    if (queued) {
      persist(queued);
    } else if (failed) {
      draftSelectedIdsRef.current = selectedIdsRef.current;
      setDraftSelectedIds(selectedIdsRef.current);
    }
  };

  const selectedSet = useMemo(() => new Set(draftSelectedIds), [draftSelectedIds]);
  const selectedLabels = useMemo(() => {
    // Without the member list nobody can be called unmatched yet: show the TMS's own names.
    if (!members) return selectedNames;
    const membersById = new Map(members.map((member) => [member.externalUserId, member] as const));
    return draftSelectedIds.map((externalUserId) => {
      const member = membersById.get(externalUserId);
      if (member) return member.displayName || member.username;
      const name = selectedNames[selectedIds.indexOf(externalUserId)];
      return intl.formatMessage(messages.unmatchedAssignee, { name: name ?? externalUserId });
    });
  }, [draftSelectedIds, intl, members, selectedIds, selectedNames]);

  const emptyLabel = intl.formatMessage(messages.selectedCount, { count: 0 });
  const { fullLabel } = getAssigneeOverflowParts(selectedLabels);
  const triggerAria =
    selectedLabels.length > 0
      ? intl.formatMessage(messages.triggerAriaWithNames, { names: fullLabel })
      : intl.formatMessage(messages.triggerAria);

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"

              disabled={disabled || save.isPending || isLoading}
              width="full"
              align="between"
              weight="regular"
              height="content"
              flushStart
            />
          }
        >
          {/* Names everyone, where the visible text shortens the list to "Ada +4". */}
          <VisuallyHidden>{triggerAria}</VisuallyHidden>
          <Text
            tagName="span"
            minWidth="0"
            flexSize="grow"
            alignment="start"
            size="small"
            aria-hidden={selectedLabels.length > 0 ? true : undefined}
          >
            <JobAssigneeOverflowLabel labels={selectedLabels} emptyLabel={emptyLabel} />
          </Text>
          <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" width="lg" padding="0" sideOffset={4}>
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
            <CommandList>
              <CommandGroup>
                <CommandItem
                  value="clear-all"
                  onSelect={() => {
                    persist([]);
                    setOpen(false);
                  }}
                >
                  <FormattedMessage {...messages.clearAll} />
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup>
                <CommandItems
                  items={members ?? []}
                  search={(member) => ({
                    label: member.displayName || member.username,
                    keywords: member.role ? [member.username, member.role] : [member.username],
                  })}
                >
                  {(member) => {
                    const label = member.displayName || member.username;
                    const checked = selectedSet.has(member.externalUserId);
                    return (
                      <CommandItem
                        key={member.externalUserId}
                        value={member.externalUserId}
                        checked={checked}
                        onSelect={() => {
                          const next = toggleValue(
                            draftSelectedIdsRef.current,
                            member.externalUserId,
                          );
                          persist(next);
                        }}
                      >
                        <span
                          className={cn(
                            "size-3.5 shrink-0 rounded-sm border border-border",
                            checked && "bg-primary-solid border-primary",
                          )}
                          aria-hidden
                        />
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
                          {member.role ? (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.username} · {member.role}
                            </Text>
                          ) : (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.username}
                            </Text>
                          )}
                        </Text>
                      </CommandItem>
                    );
                  }}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>
              {isLoading ? (
                <FormattedMessage {...messages.loading} />
              ) : (
                <FormattedMessage {...messages.empty} />
              )}
            </CommandEmpty>
          </Command>
        </PopoverContent>
      </Popover>
    </WithFailureNotice>
  );
}
