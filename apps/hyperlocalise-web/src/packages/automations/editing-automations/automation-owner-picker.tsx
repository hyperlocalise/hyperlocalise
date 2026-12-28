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
import { CaretDownIcon, UserIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";
import { peopleGroups } from "@/packages/workspace/choosing-people/people-options";
import type { PersonChoice } from "@/packages/workspace/choosing-people/person-choice";

import { automationOwnerPickerMessages as messages } from "./automation-owner-picker.messages";

/** Someone who can own an automation. `name` is their email address when they have no name. */
export type AutomationOwner = Pick<
  PersonChoice,
  "id" | "name" | "email" | "userId" | "avatarUrl" | "isCurrentUser"
>;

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
      <PropertyMenu
        name={intl.formatMessage(messages.ownerLabel)}
        value={triggerLabel}
        trigger={
          <Button
            type="button"
            variant="link"
            disabled={disabled || save.isPending}
            tone="muted"
            weight="regular"
          >
            <UserIcon className="size-4" />
            <VisuallyHidden>
              <FormattedMessage {...messages.ownerLabel} />:{" "}
            </VisuallyHidden>
            {status === "loading" ? (
              <Skeleton shape="round" height={3.5} width={20} />
            ) : (
              triggerLabel
            )}
            <CaretDownIcon className="size-3.5" />
          </Button>
        }
        width="xl"
        searchPlaceholder={intl.formatMessage(messages.searchPlaceholder)}
        loading={status === "loading"}
        emptyMessage={intl.formatMessage(
          status === "failed" ? messages.loadFailed : messages.empty,
        )}
        groups={peopleGroups(intl, {
          people: people.map((person) => ({ ...person, description: person.email })),
          isChecked: (id) => id === ownerId,
          onSelect: (id) => {
            if (id !== ownerId && !save.isPending) save.start(id);
          },
        })}
      />
      {saved.markAt()}
    </>
  );
}
