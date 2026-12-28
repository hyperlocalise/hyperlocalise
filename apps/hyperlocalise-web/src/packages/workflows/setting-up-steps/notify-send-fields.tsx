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
import { useMemo } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DAY_MS, displayTimeZone, zoneOffsetMs } from "@/lib/time-zone/calendar-day";
import type { VisualNotifySend } from "@/lib/visual-workflows/schema/types";
import { formatTimeOfDay } from "@/lib/time-zone/format-timestamp";

import { notifySendFieldsMessages as messages } from "./notify-send-fields.messages";

/** Keep in step with `visualNotifySendSchema` in `schema/definition-schema.ts`. */
export const NOTIFY_GATHER_MIN_MINUTES = 1;
export const NOTIFY_GATHER_MAX_MINUTES = 60;
export const NOTIFY_GATHER_DEFAULT_MINUTES = 5;
/** The hour a daily summary starts at when first chosen: nine in the morning, the person's time. */
const DAILY_DEFAULT_LOCAL_HOUR = 9;
const HOURS_IN_DAY = 24;

type SendMode = VisualNotifySend["mode"];

/** Today at this hour UTC, which a formatter shows as the person's own time of day. */
function utcHourToday(hourUtc: number, now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc));
}

/** The UTC hour that is this hour of the day where the person is, to the nearest whole hour. */
export function localHourToUtc(localHour: number, timezoneOffsetMinutes: number): number {
  const utc = Math.round((localHour * 60 + timezoneOffsetMinutes) / 60);
  return ((utc % HOURS_IN_DAY) + HOURS_IN_DAY) % HOURS_IN_DAY;
}

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return NOTIFY_GATHER_DEFAULT_MINUTES;
  return Math.min(
    Math.max(Math.round(value), NOTIFY_GATHER_MIN_MINUTES),
    NOTIFY_GATHER_MAX_MINUTES,
  );
}

/** The UTC hour a new daily summary starts with: the morning in `timeZone`. */
export function defaultDailyHourUtc(timeZone: string, now = new Date()): number {
  const hourUtcAt = (at: Date) =>
    localHourToUtc(DAILY_DEFAULT_LOCAL_HOUR, -zoneOffsetMs(at.getTime(), timeZone) / 60_000);
  // The clocks may change today, so what counts is the offset at that hour and not the one now.
  return hourUtcAt(utcHourToday(hourUtcAt(now), now));
}

/** How a step that gathers its messages reads on its card; undefined when it sends each time. */
export function describeNotifySend(
  intl: IntlShape,
  send: VisualNotifySend | undefined,
): string | undefined {
  switch (send?.mode) {
    case "gather":
      return intl.formatMessage(messages.cardGather, { minutes: send.minutes });
    case "hourly":
      return intl.formatMessage(messages.cardHourly);
    case "daily":
      return intl.formatMessage(messages.cardDaily);
    default:
      return undefined;
  }
}

/**
 * When a Slack or email step sends: each time it runs, or gathered with its other runs into one
 * message. "Each time" is stored as no setting, as steps made before this choice have. A daily
 * summary's hour is stored in UTC and shown, and picked, as the person's own time of day.
 */
export function NotifySendFields({
  idPrefix,
  send,
  onChange,
}: {
  /** Starts the ids of the controls, so two steps' fields do not share one. */
  idPrefix: string;
  send: VisualNotifySend | undefined;
  onChange: (send: VisualNotifySend | undefined) => void;
}) {
  const intl = useIntl();
  const mode: SendMode = send?.mode ?? "each";
  const modeItems: { value: SendMode; label: string }[] = [
    { value: "each", label: intl.formatMessage(messages.sendEach) },
    { value: "gather", label: intl.formatMessage(messages.sendGather) },
    { value: "hourly", label: intl.formatMessage(messages.sendHourly) },
    { value: "daily", label: intl.formatMessage(messages.sendDaily) },
  ];
  const timeZone = displayTimeZone(intl);
  // Every UTC hour as the time of day it is for the person, in the order of their day.
  const hourItems = useMemo(
    () =>
      Array.from({ length: HOURS_IN_DAY }, (_, hourUtc) => {
        const date = utcHourToday(hourUtc);
        return {
          value: String(hourUtc),
          label: formatTimeOfDay(date, intl),
          order: (date.getTime() + zoneOffsetMs(date.getTime(), timeZone) + DAY_MS) % DAY_MS,
        };
      }).sort((left, right) => left.order - right.order),
    [intl, timeZone],
  );

  const changeMode = (next: SendMode) => {
    switch (next) {
      case "each":
        return onChange(undefined);
      case "gather":
        return onChange({ mode: "gather", minutes: NOTIFY_GATHER_DEFAULT_MINUTES });
      case "hourly":
        return onChange({ mode: "hourly" });
      case "daily":
        return onChange({
          mode: "daily",
          hourUtc: defaultDailyHourUtc(timeZone),
        });
    }
  };

  return (
    <Box display="grid" spacing="1.5u" data-slot="notify-send">
      <Box display="grid" spacing="1u">
        <Label htmlFor={`${idPrefix}-send`}>
          <FormattedMessage {...messages.sendLabel} />
        </Label>
        <Select
          value={mode}
          items={modeItems}
          onValueChange={(value) => {
            const next = modeItems.find((item) => item.value === value);
            if (next) changeMode(next.value);
          }}
        >
          <SelectTrigger id={`${idPrefix}-send`} width="full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {modeItems.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Box>
      {send?.mode === "gather" ? (
        <Box display="grid" spacing="1u">
          <Label htmlFor={`${idPrefix}-send-minutes`}>
            <FormattedMessage {...messages.gatherMinutesLabel} />
          </Label>
          <Input
            id={`${idPrefix}-send-minutes`}
            type="number"
            inputMode="numeric"
            width="3xs"
            min={NOTIFY_GATHER_MIN_MINUTES}
            max={NOTIFY_GATHER_MAX_MINUTES}
            step={1}
            value={send.minutes}
            onChange={(event) => {
              // An empty box keeps the last number, so the step never stores one out of range.
              if (event.target.value.trim() === "") return;
              onChange({ mode: "gather", minutes: clampMinutes(Number(event.target.value)) });
            }}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.gatherHelp} values={{ minutes: send.minutes }} />
          </Text>
        </Box>
      ) : null}
      {send?.mode === "hourly" ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.hourlyHelp} />
        </Text>
      ) : null}
      {send?.mode === "daily" ? (
        <Box display="grid" spacing="1u">
          <Label htmlFor={`${idPrefix}-send-hour`}>
            <FormattedMessage {...messages.dailyTimeLabel} />
          </Label>
          <Select
            value={String(send.hourUtc)}
            items={hourItems}
            onValueChange={(value) => {
              const hourUtc = Number(value);
              if (value !== null && Number.isInteger(hourUtc)) {
                onChange({ mode: "daily", hourUtc });
              }
            }}
          >
            <SelectTrigger id={`${idPrefix}-send-hour`} width="xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {hourItems.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Text size="small" tone="subtle">
            {timeZone ? (
              <FormattedMessage {...messages.dailyHelp} values={{ timeZone }} />
            ) : (
              <FormattedMessage {...messages.dailyHelpNoZone} />
            )}
          </Text>
        </Box>
      ) : null}
    </Box>
  );
}

/** A Slack step's Send choice and its "reply in the thread" checkbox. */
export function NotifySlackSendFields({
  send,
  replyInThread,
  onChangeSend,
  onChangeReplyInThread,
}: {
  send: VisualNotifySend | undefined;
  replyInThread: boolean | undefined;
  onChangeSend: (send: VisualNotifySend | undefined) => void;
  /** Called with true when checked and undefined when not, which is how it is stored. */
  onChangeReplyInThread: (replyInThread: true | undefined) => void;
}) {
  return (
    <>
      <NotifySendFields idPrefix="vw-slack" send={send} onChange={onChangeSend} />
      <Box display="grid" spacing="0.5u">
        <Row spacing="1u" alignY="center" width="auto">
          <Checkbox
            id="vw-slack-reply-in-thread"
            checked={replyInThread === true}
            onCheckedChange={(checked) =>
              onChangeReplyInThread(checked === true ? true : undefined)
            }
          />
          <Label htmlFor="vw-slack-reply-in-thread">
            <FormattedMessage {...messages.replyInThread} />
          </Label>
        </Row>
        <Box tagName="p" paddingStart="3u" textSize="xsmall" textTone="subtle">
          <FormattedMessage {...messages.replyInThreadHelp} />
        </Box>
      </Box>
    </>
  );
}
