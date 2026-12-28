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

import { AwayIcon, HasTimeIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { DateRangeInput, type DateRangeValue } from "@/components/ui/date-input";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { OptionEntry, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { useAction } from "@/hooks/use-action";
import { calendarDay, displayTimeZone } from "@/lib/time-zone/calendar-day";

import {
  availabilityLabel,
  formatAvailabilityDays,
  type AvailabilityKind,
  type AvailabilityPeriod,
} from "./availability";
import { availabilityMessages as messages } from "./availability.messages";

export type NewAvailabilityPeriod = {
  kind: AvailabilityKind;
  startsOn: string;
  endsOn: string;
  /** Decides when these days start and end. */
  timezone: string;
};

/**
 * The button on My jobs where people say when they are away or have time for more work. It shows
 * what they said last, so they see it before anyone else does.
 */
export function MyAvailability({
  periods,
  loadFailed = false,
  onRetry,
  onAdd,
  onRemove,
}: {
  /** The person's own periods that are not over, the earliest first. Undefined while they load. */
  periods: readonly AvailabilityPeriod[] | undefined;
  loadFailed?: boolean;
  onRetry: () => void;
  onAdd: (period: NewAvailabilityPeriod) => Promise<unknown>;
  onRemove: (periodId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [isOpen, setIsOpen] = useState(false);
  // Unlike for others, the next period comes before a later one, whatever it says.
  const main = periods?.find(({ isNow, kind }) => isNow && kind === "away") ?? periods?.[0];
  const state = main ? availabilityLabel(intl, main) : null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-haspopup="dialog"
        aria-label={state ? intl.formatMessage(messages.buttonName, { state }) : undefined}
        onClick={() => setIsOpen(true)}
      >
        {main?.kind === "away" ? <AwayIcon /> : <HasTimeIcon />}
        {state ?? <FormattedMessage {...messages.button} />}
      </Button>
      {isOpen ? (
        <AvailabilityDialog
          periods={periods ?? []}
          loadFailed={loadFailed}
          onRetry={onRetry}
          onAdd={onAdd}
          onRemove={onRemove}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </>
  );
}

function AvailabilityDialog({
  periods,
  loadFailed,
  onRetry,
  onAdd,
  onRemove,
  onClose,
}: {
  periods: readonly AvailabilityPeriod[];
  loadFailed: boolean;
  onRetry: () => void;
  onAdd: (period: NewAvailabilityPeriod) => Promise<unknown>;
  onRemove: (periodId: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const timezone = displayTimeZone(intl);
  const today = calendarDay(new Date(), timezone);
  const [kind, setKind] = useState<AvailabilityKind>("away");
  const [days, setDays] = useState<DateRangeValue>({ from: today, to: "" });
  const showFailure = (_input: unknown, error: unknown) =>
    failure.show(intl.formatMessage(messages.saveFailed), error);
  const add = useAction({
    onStart: failure.clear,
    run: onAdd,
    onDone: onClose,
    onFail: showFailure,
  });
  const remove = useAction({ onStart: failure.clear, run: onRemove, onFail: showFailure });
  const isPending = add.isPending || remove.isPending;
  const kindLabel = {
    away: intl.formatMessage(messages.away),
    has_time: intl.formatMessage(messages.hasTime),
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.explanation} />}
      showDescription
      size="lg"
      failure={failure.notice}
      submitLabel={<FormattedMessage {...messages.add} />}
      submitDisabled={remove.isPending}
      missing={[(!days.from || !days.to) && intl.formatMessage(messages.daysRequired)]}
      pending={add.isPending}
      onSubmit={() => add.start({ kind, startsOn: days.from, endsOn: days.to, timezone })}
    >
      {loadFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
        />
      ) : null}
      <OptionRow label={<FormattedMessage {...messages.kind} />}>
        <OptionSelect<AvailabilityKind>
          label={intl.formatMessage(messages.kind)}
          value={kind}
          disabled={isPending}
          onValueChange={setKind}
          options={[
            { value: "away", label: kindLabel.away, icon: <AwayIcon /> },
            { value: "has_time", label: kindLabel.has_time, icon: <HasTimeIcon /> },
          ]}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.days} />}>
        <DateRangeInput
          value={days}
          onValueChange={setDays}
          fromLabel={intl.formatMessage(messages.firstDay)}
          toLabel={intl.formatMessage(messages.lastDay)}
          min={today}
          today={today}
          disabled={isPending}
        />
      </OptionRow>
      {periods.length > 0 ? (
        <List aria-label={intl.formatMessage(messages.planned)}>
          {periods.map((period) => {
            const name = intl.formatMessage(messages.period, {
              kind: kindLabel[period.kind],
              days: formatAvailabilityDays(intl, period, "full"),
            });
            return (
              <ListItem key={period.id}>
                <OptionEntry
                  icon={period.kind === "away" ? <AwayIcon /> : <HasTimeIcon />}
                  name={name}
                  removeLabel={intl.formatMessage(messages.remove, { period: name })}
                  disabled={isPending}
                  onRemove={() => remove.start(period.id)}
                />
              </ListItem>
            );
          })}
        </List>
      ) : null}
    </FormDialog>
  );
}
