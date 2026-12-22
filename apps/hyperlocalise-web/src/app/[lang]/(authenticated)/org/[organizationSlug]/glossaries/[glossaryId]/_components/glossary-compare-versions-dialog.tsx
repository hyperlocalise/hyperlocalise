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
import { useId, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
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
import { cn } from "@/lib/primitives/cn";

import { glossaryConceptHistoryMessages as messages } from "./glossary-concept-history-page.messages";
import { compareGlossaryVersions } from "./glossary-version-compare";
import { GlossaryLoadError } from "./glossary-load-error";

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
    <Box display="grid" minHeight="0" spacing="2u" overflow="scrollY">
      <div className="grid gap-3 px-0.5 sm:grid-cols-2">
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
      </div>
      {failed ? (
        <GlossaryLoadError
          title={messages.compareFailed}
          error={failed.error}
          onRetry={() => void failed.refetch()}
          isRetrying={failed.isFetching}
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
          <Box overflow="scrollX" borderRadius="medium" border="standard">
            <table className="w-full min-w-[34rem] table-fixed text-start text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="w-44 px-3 py-2 text-start font-medium">
                    <FormattedMessage {...messages.fieldColumn} />
                  </th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    <FormattedMessage {...messages.olderVersion} />
                  </th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    <FormattedMessage {...messages.newerVersion} />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.key} data-changed={row.changed || undefined} className="align-top">
                    <th
                      scope="row"
                      className="px-3 py-2 text-start text-sm font-normal text-muted-foreground first-letter:uppercase"
                    >
                      {row.label}
                      {row.changed ? (
                        <VisuallyHidden>
                          {" "}
                          <FormattedMessage {...messages.compareChanged} />
                        </VisuallyHidden>
                      ) : null}
                    </th>
                    <VersionCell
                      value={row.before}
                      className={row.changed ? "bg-destructive-muted" : ""}
                    />
                    <VersionCell
                      value={row.after}
                      className={row.changed ? "bg-success-muted" : ""}
                    />
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        </>
      )}
    </Box>
  );
}

function VersionCell({ value, className }: { value: string | null; className: string }) {
  return <td className={cn("px-3 py-2 text-pretty wrap-anywhere", className)}>{value ?? "—"}</td>;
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
  versions: { id: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} width="full">
          <SelectValue>{versions.find((version) => version.id === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {versions.map((version) => (
            <SelectItem key={version.id} value={version.id} label={version.label}>
              {version.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
