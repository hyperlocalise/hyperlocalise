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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  formatVideoTime,
  parseVideoTime,
} from "@/packages/screenshots/describing-screenshots/video-time";

import { captureVideoDialogMessages as messages } from "./capture-video-dialog.messages";

/** The two times as typed. */
export type VideoTimeRangeInput = { start: string; end: string };

/** The times in milliseconds; null when they are not a range of the recording. */
export function parseVideoTimeRange({ start, end }: VideoTimeRangeInput, durationMs: number) {
  const startMs = parseVideoTime(start);
  const endMs = parseVideoTime(end);
  // The fields show tenths, so the end of the video can round past its length.
  if (startMs === null || endMs === null || endMs > Math.ceil(durationMs / 100) * 100) return null;
  const range = { startMs, endMs: Math.min(endMs, durationMs) };
  return range.startMs < range.endMs ? range : null;
}

/** Fields for when a string is on screen, each with a button that takes the player's time. */
export function VideoTimeRangeFields({
  value,
  onChange,
  durationMs,
  currentTime,
}: {
  value: VideoTimeRangeInput;
  onChange: (value: VideoTimeRangeInput) => void;
  durationMs: number;
  /** The player's time, as the fields show it. */
  currentTime: () => string;
}) {
  return (
    <>
      <Grid columns={{ base: 1, small: 2 }} spacing="1.5u">
        <TimeField
          label={messages.start}
          useCurrentLabel={messages.useCurrentStart}
          value={value.start}
          onChange={(start) => onChange({ ...value, start })}
          onUseCurrent={() => onChange({ ...value, start: currentTime() })}
        />
        <TimeField
          label={messages.end}
          useCurrentLabel={messages.useCurrentEnd}
          value={value.end}
          onChange={(end) => onChange({ ...value, end })}
          onUseCurrent={() => onChange({ ...value, end: currentTime() })}
        />
      </Grid>
      {value.end !== "" && !parseVideoTimeRange(value, durationMs) ? (
        <Text size="xsmall" tone="critical" role="status">
          <FormattedMessage
            {...messages.rangeInvalid}
            values={{ duration: formatVideoTime(durationMs) }}
          />
        </Text>
      ) : null}
    </>
  );
}

function TimeField({
  label,
  useCurrentLabel,
  value,
  onChange,
  onUseCurrent,
}: {
  label: MessageDescriptor;
  useCurrentLabel: MessageDescriptor;
  value: string;
  onChange: (value: string) => void;
  onUseCurrent: () => void;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...label} />
      </Text>
      <Row spacing="1u">
        <Input
          font="mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={intl.formatMessage(label)}
        />
        <Button
          type="button"
          variant="outline"
          aria-label={intl.formatMessage(useCurrentLabel)}
          onClick={onUseCurrent}
        >
          <FormattedMessage {...messages.useCurrentTime} />
        </Button>
      </Row>
    </Rows>
  );
}
