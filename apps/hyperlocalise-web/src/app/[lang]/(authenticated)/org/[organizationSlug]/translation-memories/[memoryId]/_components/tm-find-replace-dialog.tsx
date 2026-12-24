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
import { RevisionDiffText } from "@/components/content-editor/activity-log/content-editor-revision-diff-text";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { OperationProgress } from "@/components/ui/operation-progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text } from "@/components/ui/typography";
import { Language, LanguageRoute } from "@/components/ui/language";
import type {
  MemoryEntryReplacePreview,
  MemoryEntryReplaceRequest,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { SelectionResult } from "@/components/ui/selection-result";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  parseTmEntryListSearchParams,
  tmEntryListStateToBulkFilters,
} from "../store/tm-entry-list-state";
import { replaceInTmEntries } from "./tm-find-replace";
import { tmFindReplaceMessages as messages } from "./tm-find-replace.messages";

const FIELDS = ["target", "source", "both"] as const;
const FIELD_MESSAGES = {
  target: messages.fieldTarget,
  source: messages.fieldSource,
  both: messages.fieldBoth,
} satisfies Record<(typeof FIELDS)[number], unknown>;
/** The value of the option that sets no locale. */
const EVERY_LOCALE = "all";

/** The texts of an entry that change, the source first. */
function changesOf(
  sample: MemoryEntryReplacePreview["samples"][number],
  field: (typeof FIELDS)[number],
) {
  if (field !== "both") {
    const before = field === "target" ? sample.targetText : sample.sourceText;
    return [{ text: field, before, after: sample.replacedText }];
  }
  return [
    { text: "source" as const, before: sample.sourceText, after: sample.replacedSource },
    { text: "target" as const, before: sample.targetText, after: sample.replacedTarget },
  ].flatMap(({ after, ...change }) => (after == null ? [] : [{ ...change, after }]));
}

/** Finds text in the entries of a memory, shows what would change, then changes all of them. */
export function TmFindReplaceDialog({
  organizationSlug,
  memoryId,
  localeCoverage,
  onChanged,
  onReplaced,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** Runs after a failure too, which can have changed some entries. */
  onChanged: () => unknown;
  /** What was changed, to show with the entries. */
  onReplaced: (result: SelectionResult) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const id = useId();
  const { client } = useGoSvcClient();
  const searchParams = useSearchParams();
  // The filters the list had when this opened. The locale has its own field.
  const [{ targetLocale: listLocale, ...listFilters }] = useState(() =>
    tmEntryListStateToBulkFilters(
      parseTmEntryListSearchParams(new URLSearchParams(searchParams.toString())),
    ),
  );
  const isListFiltered = Object.keys(listFilters).length > 0;
  const [locale, setLocale] = useState(listLocale ?? EVERY_LOCALE);
  const locales = [...new Set([...localeCoverage, ...(listLocale ? [listLocale] : [])])].toSorted();
  const [input, setInput] = useState<Omit<MemoryEntryReplaceRequest, "filters">>({
    find: "",
    replace: "",
    field: "target",
    matchCase: false,
    wholeWord: false,
  });
  const [onlyFiltered, setOnlyFiltered] = useState(true);
  const [updated, setUpdated] = useState(0);
  const [isStopping, setIsStopping] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const preview = useMutation({
    mutationFn: async (request: MemoryEntryReplaceRequest) => {
      const body = await client.memory.entries.previewReplace(organizationSlug, memoryId, request);
      return { request, ...body.replacePreview };
    },
  });
  const found = preview.data;
  const skippedMarkup = found?.skippedMarkup ?? 0;

  const replace = useMutation({
    mutationFn: ({
      request,
      asOf,
    }: MemoryEntryReplacePreview & { request: MemoryEntryReplaceRequest }) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setUpdated(0);
      setIsStopping(false);
      return replaceInTmEntries({
        client,
        organizationSlug,
        memoryId,
        request,
        asOf,
        signal: controller.signal,
        onProgress: (count) => {
          setUpdated(count);
        },
      });
    },
    onSuccess: (result) => {
      const changed = intl.formatMessage(result.stopped ? messages.stopped : messages.replaced, {
        count: result.updated,
      });
      const skipped =
        result.skipped > 0 ? [intl.formatMessage(messages.skipped, { count: result.skipped })] : [];
      onClose();
      onReplaced(
        result.stopped ? { reasons: [changed, ...skipped] } : { title: changed, reasons: skipped },
      );
    },
    onSettled: () => onChanged(),
  });

  const change = (patch: Partial<typeof input>) => {
    setInput((current) => ({ ...current, ...patch }));
    // What was found no longer fits what is typed.
    preview.reset();
    replace.reset();
  };

  const error = preview.error
    ? goSvcErrorMessage(preview.error, intl.formatMessage(messages.findFailed))
    : replace.error
      ? goSvcErrorMessage(replace.error, intl.formatMessage(messages.replaceFailed))
      : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // A replace keeps running until it is stopped, so its dialog stays.
        if (!open && !replace.isPending) onClose();
      }}
    >
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Rows spacing="2u">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!input.find || preview.isPending || replace.isPending) return;
                replace.reset();
                preview.mutate({
                  ...input,
                  filters: {
                    ...(onlyFiltered ? listFilters : {}),
                    ...(locale === EVERY_LOCALE ? {} : { targetLocale: locale }),
                  },
                });
              }}
            >
              <Rows spacing="2u">
                <Field density="compact">
                  <FieldLabel htmlFor={`${id}-find`}>
                    <FormattedMessage {...messages.findLabel} />
                  </FieldLabel>
                  <Input
                    id={`${id}-find`}
                    value={input.find}
                    maxLength={256}
                    autoFocus
                    disabled={replace.isPending}
                    onChange={(event) => change({ find: event.target.value })}
                  />
                </Field>
                <Field density="compact">
                  <FieldLabel htmlFor={`${id}-replace`}>
                    <FormattedMessage {...messages.replaceLabel} />
                  </FieldLabel>
                  <Input
                    id={`${id}-replace`}
                    value={input.replace}
                    maxLength={1024}
                    disabled={replace.isPending}
                    onChange={(event) => change({ replace: event.target.value })}
                  />
                </Field>
                <Rows spacing="1u" align="start">
                  <Text tagName="span" size="small" weight="medium" id={`${id}-field`}>
                    <FormattedMessage {...messages.fieldLabel} />
                  </Text>
                  <ToggleGroup<(typeof FIELDS)[number]>
                    size="sm"
                    value={[input.field]}
                    disabled={replace.isPending}
                    aria-labelledby={`${id}-field`}
                    onValueChange={([field]) => {
                      if (field) change({ field });
                    }}
                  >
                    {FIELDS.map((field) => (
                      <ToggleGroupItem key={field} value={field}>
                        <FormattedMessage {...FIELD_MESSAGES[field]} />
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Rows>
                <Field density="compact">
                  <FieldLabel id={`${id}-locale`}>
                    <FormattedMessage {...messages.localeLabel} />
                  </FieldLabel>
                  <Select
                    value={locale}
                    disabled={replace.isPending}
                    onValueChange={(value) => {
                      if (!value) return;
                      setLocale(value);
                      change({});
                    }}
                  >
                    <SelectTrigger aria-labelledby={`${id}-locale`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={EVERY_LOCALE}>
                        {intl.formatMessage(messages.allLocales)}
                      </SelectItem>
                      {locales.map((option) => (
                        <SelectItem key={option} value={option}>
                          <Language locale={option} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Row spacing="2u" wrap="wrap" constrainChildren={false} width="auto">
                  {(["matchCase", "wholeWord"] as const).map((option) => (
                    <Label key={option} weight="regular">
                      <Checkbox
                        checked={input[option]}
                        disabled={replace.isPending}
                        onCheckedChange={(checked) => change({ [option]: checked === true })}
                      />
                      <FormattedMessage {...messages[option]} />
                    </Label>
                  ))}
                  {isListFiltered ? (
                    <Label weight="regular">
                      <Checkbox
                        checked={onlyFiltered}
                        disabled={replace.isPending}
                        onCheckedChange={(checked) => {
                          setOnlyFiltered(checked === true);
                          change({});
                        }}
                      />
                      <FormattedMessage {...messages.onlyFiltered} />
                    </Label>
                  ) : null}
                </Row>
                <Box>
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    pending={preview.isPending}
                    pendingLabel={<FormattedMessage {...messages.finding} />}
                    disabled={!input.find || preview.isPending || replace.isPending}
                  >
                    <MagnifyingGlassIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.find} />
                  </Button>
                </Box>
              </Rows>
            </form>

            {error ? (
              <Text role="alert" size="small" tone="critical">
                {replace.error && updated > 0
                  ? intl.formatMessage(messages.interrupted, { count: updated, reason: error })
                  : error}
              </Text>
            ) : null}

            {found ? (
              <Rows spacing="1u">
                <Box aria-live="polite">
                  <Text size="small">
                    {found.matching === 0 ? (
                      <FormattedMessage {...messages.noMatches} />
                    ) : (
                      <FormattedMessage
                        {...(found.truncated ? messages.summaryTruncated : messages.summary)}
                        values={{ count: found.matching }}
                      />
                    )}{" "}
                    {found.samples.length < found.matching ? (
                      <FormattedMessage
                        {...messages.samples}
                        values={{ count: found.samples.length }}
                      />
                    ) : null}
                  </Text>
                  {(
                    [
                      [messages.previewSkippedMarkup, skippedMarkup],
                      [messages.previewSkipped, found.skipped - skippedMarkup],
                    ] as const
                  ).map(([message, count]) =>
                    count > 0 ? (
                      <Text key={message.id} size="small" tone="subtle">
                        <FormattedMessage {...message} values={{ count }} />
                      </Text>
                    ) : null,
                  )}
                  {found.matching > 0 ? (
                    <Text size="small" tone="subtle">
                      <FormattedMessage {...messages.history} />
                    </Text>
                  ) : null}
                </Box>
                {found.samples.length > 0 ? (
                  <Box border="standard" borderRadius="medium">
                    <List variant="divided">
                      {found.samples.map((sample) => {
                        return (
                          <Box key={sample.id} tagName="li" paddingX="1.5u" paddingY="1u">
                            <Rows spacing="0.25u">
                              <Text size="xsmall" tone="subtle" breakBehavior="anywhere">
                                <LanguageRoute
                                  source={sample.sourceLocale}
                                  targets={[sample.targetLocale]}
                                  show="code"
                                />
                                {found.request.field === "target" ? ` · ${sample.sourceText}` : ""}
                                {found.request.field === "source" ? ` · ${sample.targetText}` : ""}
                              </Text>
                              {changesOf(sample, found.request.field).map(
                                ({ text, before, after }) => (
                                  <Text
                                    key={text}
                                    size="small"
                                    dir="auto"
                                    lang={
                                      text === "source" ? sample.sourceLocale : sample.targetLocale
                                    }
                                    breakBehavior="anywhere"
                                  >
                                    <RevisionDiffText
                                      before={before}
                                      after={after}
                                      locale={
                                        text === "source"
                                          ? sample.sourceLocale
                                          : sample.targetLocale
                                      }
                                    />
                                  </Text>
                                ),
                              )}
                            </Rows>
                          </Box>
                        );
                      })}
                    </List>
                  </Box>
                ) : null}
              </Rows>
            ) : null}
          </Rows>
        </DialogBody>

        {replace.isPending && found ? (
          <OperationProgress
            label={<FormattedMessage {...messages.replacing} />}
            completed={updated}
            total={found.truncated ? undefined : found.matching}
            slowHint={<FormattedMessage {...messages.replacingHint} />}
            isStopping={isStopping}
            onStop={() => {
              setIsStopping(true);
              abortRef.current?.abort();
            }}
          />
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={replace.isPending} onClick={onClose}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            pending={replace.isPending}
            disabled={!found || found.matching === 0 || replace.isPending}
            onClick={() => {
              if (found) replace.mutate(found);
            }}
          >
            {found?.truncated ? (
              <FormattedMessage {...messages.replaceAll} />
            ) : (
              <FormattedMessage {...messages.replace} values={{ count: found?.matching ?? 0 }} />
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
