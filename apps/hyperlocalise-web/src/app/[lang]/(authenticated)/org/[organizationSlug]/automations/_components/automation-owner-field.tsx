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
import { CaretDownIcon, UserIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { isWorkspaceOperatorRole } from "@/api/auth/policy";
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
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { MemberRecord } from "@/lib/go-svc/go-svc-client.types";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { automationOwnerFieldMessages as messages } from "./automation-owner-field.messages";

function memberPrimaryLabel(member: Pick<MemberRecord, "displayName" | "email">) {
  const name = member.displayName.trim();
  return name.length > 0 ? name : member.email;
}

function isAssignableAutomationOwner(member: MemberRecord) {
  return member.status === "active" && isWorkspaceOperatorRole(member.role);
}

export function AutomationOwnerField({
  organizationSlug,
  automationId,
  authorUserId,
  authorName,
  disabled = false,
  failure,
}: {
  organizationSlug: string;
  automationId: string;
  authorUserId: string | null;
  authorName?: string | null;
  disabled?: boolean;
  /** Shows that the owner was not changed. The place the field is in renders its `notice`. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const saved = useDoneMark();

  const membersQuery = useQuery({
    queryKey: ["workspace-members", organizationSlug],
    queryFn: async () => {
      try {
        return await goSvcClient.member.list(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const assignableMembers = useMemo(
    () => (membersQuery.data?.members ?? []).filter(isAssignableAutomationOwner),
    [membersQuery.data?.members],
  );

  const selectedMember = assignableMembers.find((member) => member.userId === authorUserId);
  const triggerLabel =
    selectedMember != null
      ? memberPrimaryLabel(selectedMember)
      : authorName?.trim() || intl.formatMessage(messages.unknownOwner);

  const saveOwner = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextAuthorUserId: string) => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].$patch({
        param: { organizationSlug, automationId },
        json: { authorUserId: nextAuthorUserId },
      });
      if (response.status !== 200) {
        throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
      }
      return (await response.json()).automation;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["workspace-automations", organizationSlug],
      });
      saved.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="link"
              disabled={disabled || saveOwner.isPending}
              tone="muted"
              weight="regular"
            />
          }
        >
          <UserIcon className="size-4" />
          <VisuallyHidden>
            <FormattedMessage {...messages.ownerLabel} />:{" "}
          </VisuallyHidden>
          {membersQuery.isLoading ? (
            <Skeleton shape="round" height={3.5} width={20} />
          ) : (
            triggerLabel
          )}
          <CaretDownIcon className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent align="start" padding="0" sideOffset={4}>
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
            <CommandList>
              <CommandGroup heading={intl.formatMessage(messages.ownersMenu)}>
                <CommandItems
                  items={assignableMembers}
                  search={(member) => ({
                    label: memberPrimaryLabel(member),
                    keywords: [member.email],
                  })}
                >
                  {(member) => {
                    const label = memberPrimaryLabel(member);
                    return (
                      <CommandItem
                        key={member.userId}
                        value={member.userId}
                        checked={authorUserId === member.userId}
                        onSelect={() => {
                          setOpen(false);
                          if (member.userId === authorUserId || saveOwner.isPending) {
                            return;
                          }
                          saveOwner.mutate(member.userId);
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
                            {label}
                          </Text>
                          {label !== member.email ? (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.email}
                            </Text>
                          ) : null}
                        </Text>
                      </CommandItem>
                    );
                  }}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>
              {membersQuery.isLoading ? (
                <FormattedMessage {...messages.loading} />
              ) : membersQuery.isError ? (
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
