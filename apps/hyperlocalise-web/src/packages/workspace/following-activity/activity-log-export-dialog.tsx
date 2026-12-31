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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { DateRangeInput } from "@/components/ui/date-input";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { formatFileSize } from "@/components/ui/format-file-size";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Rows } from "@/components/ui/layout/rows";
import { ListItem } from "@/components/ui/list";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { calendarDay, DAY_MS, displayTimeZone } from "@/lib/time-zone/calendar-day";
import { FULL_DAY, formatFullDay } from "@/lib/time-zone/format-timestamp";

import { activityLogExportMessages as messages } from "./activity-log-export.messages";
import { exportRange, type ExportDays } from "./activity-log-export-range";

/** A file of the activity log, which is kept for a week. */
export type ActivityLogExport = {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  from: string;
  /** The first moment after the exported days. */
  to: string;
  /** Empty when the person's account is gone. */
  createdByName: string;
  /** When the file is deleted. Null until there is one. */
  expiresAt: string | null;
  rows: number | null;
  bytes: number | null;
  /** What went wrong, in words for the person. */
  error: string | null;
};

/** The days that the dialog starts with, unless the plan shows fewer. */
const DEFAULT_DAYS = 30;

/** Whether the file of an export is still being made. */
export function isExportOnItsWay({ status }: Pick<ActivityLogExport, "status">) {
  return status === "queued" || status === "running";
}

/** Makes a CSV file of the activity between two days, and lists the files of the last week. */
export function ActivityLogExportDialog({
  open,
  onOpenChange,
  exports,
  historyDays,
  unavailable,
  onExport,
  onDownload,
  now: fixedNow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exports: readonly ActivityLogExport[];
  /** How many days back the plan shows. Null when it shows everything. */
  historyDays: number | null;
  /** In place of the dates when the plan can't export, such as a `PlanFeatureNotice`. */
  unavailable?: ReactNode;
  /** Starts an export. The new one then shows in `exports`. */
  onExport: (range: { from: string; to: string }) => Promise<void>;
  onDownload: (exportId: string) => Promise<void>;
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  const failure = useFailureNotice();
  const [now] = useState(() => fixedNow ?? Date.now());
  const today = calendarDay(new Date(now), timeZone);
  const daysAgo = (days: number) => calendarDay(new Date(now - days * DAY_MS), timeZone);
  const [days, setDays] = useState<ExportDays>(() => ({
    from: daysAgo(Math.min(DEFAULT_DAYS, historyDays ?? DEFAULT_DAYS)),
    to: today,
  }));
  const [isStarting, setIsStarting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function start() {
    setIsStarting(true);
    failure.clear();
    try {
      await onExport(exportRange(days, timeZone));
    } catch (error) {
      failure.show(intl.formatMessage(messages.startFailed), error);
    } finally {
      setIsStarting(false);
    }
  }

  async function download(exportId: string) {
    setDownloadingId(exportId);
    failure.clear();
    try {
      await onDownload(exportId);
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), error);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      size="lg"
      failure={failure.notice}
      hasChanges={false}
      missing={[!(days.from && days.to) && intl.formatMessage(messages.missingDates)]}
      pending={isStarting}
      // The workspace makes one file at a time.
      submitDisabled={exports.some(isExportOnItsWay)}
      {...(unavailable
        ? { closeOnly: <FormattedMessage {...messages.close} /> }
        : {
            note: <FormattedMessage {...messages.note} />,
            submitLabel: <FormattedMessage {...messages.submit} />,
            onSubmit: () => void start(),
          })}
    >
      <Rows spacing="3u">
        {unavailable ?? (
          <DateRangeInput
            labels="visible"
            fromLabel={intl.formatMessage(messages.from)}
            toLabel={intl.formatMessage(messages.to)}
            value={days}
            onValueChange={setDays}
            min={historyDays === null ? undefined : daysAgo(historyDays)}
            max={today}
            today={today}
          />
        )}
        {exports.length > 0 ? (
          <Rows spacing="1u">
            <Text size="small" weight="medium">
              <FormattedMessage {...messages.recent} />
            </Text>
            <ItemGroup frame="outline">
              {exports.map((item) => (
                <ExportRow
                  key={item.id}
                  item={item}
                  isDownloading={downloadingId === item.id}
                  onDownload={() => void download(item.id)}
                />
              ))}
            </ItemGroup>
          </Rows>
        ) : null}
      </Rows>
    </FormDialog>
  );
}

function ExportRow({
  item,
  isDownloading,
  onDownload,
}: {
  item: ActivityLogExport;
  isDownloading: boolean;
  onDownload: () => void;
}) {
  const intl = useIntl();
  const period = periodOf(intl, item);
  return (
    <ListItem>
      <Item size="sm">
        <ItemContent>
          <ItemTitle>{period}</ItemTitle>
          <ItemDescription size="xsmall">{detailsOf(intl, item)}</ItemDescription>
        </ItemContent>
        <ItemActions>
          {isExportOnItsWay(item) ? (
            <StatusBadge status="running">
              <FormattedMessage {...messages.preparing} />
            </StatusBadge>
          ) : item.status === "succeeded" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              pending={isDownloading}
              onClick={onDownload}
              aria-label={intl.formatMessage(messages.downloadLabel, { period })}
            >
              <DownloadSimpleIcon />
              <FormattedMessage {...messages.download} />
            </Button>
          ) : (
            <StatusBadge status={item.status === "failed" ? "failed" : "stopped"}>
              <FormattedMessage
                {...(item.status === "failed" ? messages.failed : messages.cancelled)}
              />
            </StatusBadge>
          )}
        </ItemActions>
      </Item>
    </ListItem>
  );
}

/** The exported days. `to` is the start of the day after the last one. */
function periodOf(intl: IntlShape, { from, to }: ActivityLogExport) {
  return intl.formatDateTimeRange(new Date(from), new Date(Date.parse(to) - 1), {
    ...FULL_DAY,
    timeZone: displayTimeZone(intl),
  });
}

function detailsOf(intl: IntlShape, item: ActivityLogExport) {
  if (item.error) return item.error;
  return [
    item.createdByName,
    item.rows === null ? "" : intl.formatMessage(messages.entries, { rows: item.rows }),
    item.bytes === null ? "" : formatFileSize(intl, item.bytes),
    item.expiresAt === null
      ? ""
      : intl.formatMessage(messages.keptUntil, {
          date: formatFullDay(item.expiresAt, intl),
        }),
  ]
    .filter(Boolean)
    .join(" · ");
}
