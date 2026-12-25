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
import { ChangedText } from "@/components/ui/changed-text";
import { Grid } from "@/components/ui/layout/grid";
import { useId, useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Field, FieldLabel } from "@/components/ui/field";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { GlossaryHistoryEventRecord } from "@/lib/glossary/glossary-api.schema";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { glossaryConceptHistoryMessages as messages } from "./glossary-concept-history-page.messages";
import { compareGlossaryVersions } from "./glossary-version-compare";

type CompareProps = {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  /** Newest first; at least two. */
  events: GlossaryHistoryEventRecord[];
};

/** Shows a concept as it was after two of its changes, side by side. */
export function GlossaryCompareVersionsDialog({
  open,
  onOpenChange,
  ...props
}: CompareProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="3xl" scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.compare} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.compareDescription} />
          </DialogDescription>
        </DialogHeader>
        <CompareVersions {...props} />
      </DialogContent>
    </Dialog>
  );
}

function CompareVersions({ organizationSlug, glossaryId, conceptId, events }: CompareProps) {
  const intl = useIntl();
  const id = useId();
  const { client: goSvcClient } = useGoSvcClient();
  const [beforeId, setBeforeId] = useState(events[1]!.id);
  const [afterId, setAfterId] = useState(events[0]!.id);
  const versions = events.map((event) => ({
    id: event.id,
    label: intl.formatMessage(messages.versionOption, {
      date: intl.formatDate(event.occurredAt, { dateStyle: "medium", timeStyle: "medium" }),
      actor: event.actorDisplayName,
    }),
    avatar: (
      <PersonAvatar
        size="2xs"
        userId={event.actorUserId}
        name={event.actorDisplayName}
        avatarUrl={event.actorAvatarUrl}
      />
    ),
  }));
  const [before, after] = useQueries({
    queries: [beforeId, afterId].map((eventId) => ({
      // A snapshot takes back every later change, so a new change does not alter it.
      queryKey: ["glossary-concept-snapshot", organizationSlug, glossaryId, conceptId, eventId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        goSvcClient.glossary.concepts.historySnapshot(
          organizationSlug,
          glossaryId,
          conceptId,
          eventId,
          { signal },
        ),
    })),
  });
  const failed = [before, after].find((query) => query?.isError);
  const rows =
    before?.data && after?.data ? compareGlossaryVersions(before.data, after.data, intl) : null;

  return (
    <ScrollArea overscroll="contain" height="fill">
      <Box display="grid" spacing="2u">
        <Box paddingX="0.25u">
          <Grid columns={{ base: 1, small: 2 }} spacing="1.5u">
            <VersionSelect
              id={`${id}-before`}
              label={intl.formatMessage(messages.olderVersion)}
              value={beforeId}
              versions={versions}
              onChange={setBeforeId}
            />
            <VersionSelect
              id={`${id}-after`}
              label={intl.formatMessage(messages.newerVersion)}
              value={afterId}
              versions={versions}
              onChange={setAfterId}
            />
          </Grid>
        </Box>
        {failed ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.compareFailed} />}
            description={failed.error?.message}
            onRetry={() => void failed.refetch()}
            retrying={failed.isFetching}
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

            <Table layout="fixed" minWidth="medium" frame="outline">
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
                    <TableCell overflow="anywhere">
                      {row.before === null ? (
                        "—"
                      ) : (
                        <ChangedText
                          show="before"
                          before={row.before}
                          after={row.after}
                          whole={!row.isText}
                        />
                      )}
                    </TableCell>
                    <TableCell overflow="anywhere">
                      {row.after === null ? (
                        "—"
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
    </ScrollArea>
  );
}

function VersionSelect({
  id,
  label,
  value,
  versions,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  versions: { id: string; label: string; avatar: ReactNode }[];
  onChange: (value: string) => void;
}) {
  const chosen = versions.find((version) => version.id === value);
  return (
    <Field density="compact">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} width="full" leading={chosen?.avatar}>
          <SelectValue>{chosen?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {versions.map((version) => (
            <SelectItem
              key={version.id}
              value={version.id}
              label={version.label}
              leading={version.avatar}
            >
              {version.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
