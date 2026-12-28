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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";
import { peopleGroups } from "@/packages/workspace/choosing-people/people-options";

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
      <PropertyMenu
        multiple
        name={intl.formatMessage(messages.triggerAria)}
        value={fullLabel}
        empty={selectedLabels.length === 0}
        trigger={
          <Button
            type="button"
            variant="ghost"
            disabled={disabled || save.isPending || isLoading}
            width="full"
            align="between"
            weight="regular"
            height="content"
            flushStart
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
          </Button>
        }
        width="xl"
        searchPlaceholder={intl.formatMessage(messages.searchPlaceholder)}
        emptyMessage={intl.formatMessage(messages.empty)}
        loading={isLoading}
        onClear={draftSelectedIds.length > 0 ? () => persist([]) : undefined}
        groups={peopleGroups(intl, {
          people: (members ?? []).map(({ externalUserId, username, displayName, role }) => ({
            id: externalUserId,
            userId: externalUserId,
            name: displayName || username,
            description: role ? `${username} · ${role}` : username,
          })),
          isChecked: (id) => draftSelectedIds.includes(id),
          onSelect: (id) => persist(toggleValue(draftSelectedIdsRef.current, id)),
        })}
      />
    </WithFailureNotice>
  );
}
