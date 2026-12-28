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
import { NoValue } from "@/components/ui/no-value";
import { ChangedText } from "@/components/ui/changed-text";
import { FormattedMessage, useIntl } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { FormDialog } from "@/components/ui/form-dialog";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Box } from "@/components/ui/layout/box";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { glossaryConceptHistoryMessages as messages } from "./glossary-concept-history.messages";
import { compareGlossaryVersions } from "./comparing-versions/glossary-version-compare";
import type { GlossaryHistoryEvent } from "./glossary-changes";
import type { GlossaryConceptVersion } from "./glossary-concept-version";

/** The ids of the two changes to compare. */
export type ComparedVersions = { before: string; after: string };

type CompareProps = {
  /** Newest first. */
  events: readonly GlossaryHistoryEvent[];
  compared: ComparedVersions;
  onComparedChange: (compared: ComparedVersions) => void;
  /** The concept after each of the two changes. Left out until both have loaded. */
  versions?: { before: GlossaryConceptVersion; after: GlossaryConceptVersion };
  /** Why a version couldn't be loaded. Left out when they could. */
  loadError?: string;
  retrying: boolean;
  onRetry: () => void;
};

/** Shows a concept as it was after two of its changes, side by side. */
export function GlossaryCompareVersionsDialog({
  open,
  onOpenChange,
  events,
  compared,
  onComparedChange,
  ...props
}: CompareProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { formatMessage: t } = useIntl();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="3xl"
      title={<FormattedMessage {...messages.compare} />}
      description={<FormattedMessage {...messages.compareDescription} />}
      top={
        <Box>
          <VersionRow
            label={t(messages.olderVersion)}
            value={compared.before}
            events={events}
            onChange={(before) => onComparedChange({ ...compared, before })}
          />
          <VersionRow
            label={t(messages.newerVersion)}
            value={compared.after}
            events={events}
            onChange={(after) => onComparedChange({ ...compared, after })}
          />
        </Box>
      }
      closeOnly={<FormattedMessage {...messages.compareClose} />}
    >
      <ComparedFields {...props} />
    </FormDialog>
  );
}

function ComparedFields({
  versions,
  loadError,
  retrying,
  onRetry,
}: Pick<CompareProps, "versions" | "loadError" | "retrying" | "onRetry">) {
  const intl = useIntl();
  const rows = versions ? compareGlossaryVersions(versions.before, versions.after, intl) : null;

  return (
    <Box display="grid" spacing="2u">
      {loadError !== undefined ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.compareFailed} />}
          description={loadError}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : !rows ? (
        <Skeleton height={64} width="full" />
      ) : (
        <>
          {rows.every((row) => !row.changed) ? (
            <Text role="status" size="small" tone="subtle">
              <FormattedMessage {...messages.compareSame} />
            </Text>
          ) : null}

          <Table layout="fixed" minWidth="medium" stackBelow="small" frame="outline">
            <TableHeader>
              <TableRow>
                <TableHead width="medium">
                  <FormattedMessage {...messages.fieldColumn} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.olderVersion} />
                </TableHead>
                <TableHead>
                  <FormattedMessage {...messages.newerVersion} />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key} data-changed={row.changed || undefined} alignY="top">
                  <TableRowHeader weight="regular" tone="subtle">
                    <span className="inline-block first-letter:uppercase">{row.label}</span>
                    {row.changed ? (
                      <VisuallyHidden>
                        {" "}
                        <FormattedMessage {...messages.compareChanged} />
                      </VisuallyHidden>
                    ) : null}
                  </TableRowHeader>
                  <TableCell
                    label={<FormattedMessage {...messages.olderVersion} />}
                    overflow="anywhere"
                  >
                    {row.before === null ? (
                      <NoValue />
                    ) : (
                      <ChangedText
                        show="before"
                        before={row.before}
                        after={row.after}
                        whole={!row.isText}
                      />
                    )}
                  </TableCell>
                  <TableCell
                    label={<FormattedMessage {...messages.newerVersion} />}
                    overflow="anywhere"
                  >
                    {row.after === null ? (
                      <NoValue />
                    ) : (
                      <ChangedText
                        show="after"
                        before={row.before}
                        after={row.after}
                        whole={!row.isText}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </Box>
  );
}

/** Picks a change by when it was made and by whom. */
function VersionRow({
  label,
  value,
  events,
  onChange,
}: {
  label: string;
  value: string;
  events: readonly GlossaryHistoryEvent[];
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const options = events.map((event) => ({
    value: event.id,
    label: intl.formatMessage(messages.versionOption, {
      date: formatTimestamp(event.occurredAt, intl, { seconds: true }),
      actor: event.actorDisplayName,
    }),
    icon: (
      <PersonAvatar
        size="2xs"
        userId={event.actorUserId}
        name={event.actorDisplayName}
        avatarUrl={event.actorAvatarUrl}
      />
    ),
    checked: event.id === value,
    onSelect: () => onChange(event.id),
  }));
  const chosen = options.find((option) => option.checked);
  return (
    <OptionRow label={label}>
      <PropertyMenu
        name={label}
        value={chosen?.label ?? intl.formatMessage(messages.chooseVersion)}
        icon={chosen?.icon}
        empty={!chosen}
        searchPlaceholder={intl.formatMessage(messages.chooseVersion)}
        groups={[{ id: "versions", options }]}
        showCaret
        width="lg"
      />
    </OptionRow>
  );
}
