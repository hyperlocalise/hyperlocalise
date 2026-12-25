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
import {
  ColumnsIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  TextTIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionCheckbox, OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { ResultList } from "@/components/ui/result-list";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Text } from "@/components/ui/typography";
import { LanguageFlag, LanguageRoute } from "@/components/ui/language";
import type {
  MemoryEntryReplacePreview,
  MemoryEntryReplaceRequest,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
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
const FIELD_ICONS = {
  target: <TranslateIcon aria-hidden className="size-3.5" />,
  source: <TextTIcon aria-hidden className="size-3.5" />,
  both: <ColumnsIcon aria-hidden className="size-3.5" />,
} satisfies Record<(typeof FIELDS)[number], ReactNode>;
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

/** Entries that have the text but stay as they are, and why. */
function SkippedEntries({ markup, other }: { markup: number; other: number }) {
  const lines = [
    { id: "markup", message: messages.previewSkippedMarkup, count: markup },
    { id: "other", message: messages.previewSkipped, count: other },
  ].filter(({ count }) => count > 0);
  return lines.length > 0 ? (
    <ResultList
      lines={lines.map(({ id, message, count }) => ({
        id,
        status: "stopped",
        text: <FormattedMessage {...message} values={{ count }} />,
      }))}
    />
  ) : null;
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

  const failed = preview.error ?? replace.error;
  const reason = failed ? goSvcErrorMessage(failed, "") : "";
  const canReplace = found !== undefined && found.matching > 0;

  const find = () => {
    if (!input.find || preview.isPending || replace.isPending) return;
    replace.reset();
    preview.mutate({
      ...input,
      filters: {
        ...(onlyFiltered ? listFilters : {}),
        ...(locale === EVERY_LOCALE ? {} : { targetLocale: locale }),
      },
    });
  };
  /** Enter only looks again, because a replace can't be undone. */
  const findOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.metaKey || event.ctrlKey || isComposing(event)) return;
    event.preventDefault();
    find();
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // A replace keeps running until it is stopped, so its dialog stays.
        if (!open && !replace.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      failure={
        failed ? (
          <FailureNotice
            title={intl.formatMessage(preview.error ? messages.findFailed : messages.replaceFailed)}
            reason={
              replace.error && updated > 0
                ? intl.formatMessage(messages.interrupted, { count: updated, reason })
                : reason
            }
          />
        ) : null
      }
      warning={
        found && found.matching > 0 ? (
          <>
            <FormattedMessage
              {...(found.truncated ? messages.summaryTruncated : messages.summary)}
              values={{ count: found.matching }}
            />{" "}
            {found.samples.length < found.matching ? (
              <FormattedMessage {...messages.samples} values={{ count: found.samples.length }} />
            ) : null}
          </>
        ) : null
      }
      note={found?.matching === 0 ? <FormattedMessage {...messages.noMatches} /> : null}
      progress={
        replace.isPending && found ? (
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
        ) : null
      }
      submitIcon={canReplace ? undefined : <MagnifyingGlassIcon data-icon="inline-start" />}
      submitLabel={
        !canReplace ? (
          <FormattedMessage {...messages.find} />
        ) : found.truncated ? (
          <FormattedMessage {...messages.replaceAll} />
        ) : (
          <FormattedMessage {...messages.replace} values={{ count: found.matching }} />
        )
      }
      submitDisabled={!input.find}
      pending={preview.isPending || replace.isPending}
      onSubmit={() => {
        if (canReplace) replace.mutate(found);
        else find();
      }}
    >
      <OptionRow label={<FormattedMessage {...messages.findLabel} />}>
        <OptionInput
          autoFocus
          width="full"
          label={intl.formatMessage(messages.findLabel)}
          icon={<MagnifyingGlassIcon />}
          value={input.find}
          maxLength={256}
          disabled={replace.isPending}
          onKeyDown={findOnEnter}
          onValueChange={(value) => change({ find: value })}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.replaceLabel} />}>
        <OptionInput
          width="full"
          label={intl.formatMessage(messages.replaceLabel)}
          icon={<PencilSimpleIcon />}
          value={input.replace}
          maxLength={1024}
          disabled={replace.isPending}
          onKeyDown={findOnEnter}
          onValueChange={(value) => change({ replace: value })}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.fieldLabel} />}>
        <OptionSelect
          label={intl.formatMessage(messages.fieldLabel)}
          value={input.field}
          disabled={replace.isPending}
          onValueChange={(field) => change({ field })}
          options={FIELDS.map((field) => ({
            value: field,
            label: intl.formatMessage(FIELD_MESSAGES[field]),
            icon: FIELD_ICONS[field],
          }))}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.localeLabel} />}>
        <OptionSelect
          label={intl.formatMessage(messages.localeLabel)}
          value={locale}
          disabled={replace.isPending}
          onValueChange={(value) => {
            setLocale(value);
            change({});
          }}
          options={[
            {
              value: EVERY_LOCALE,
              label: intl.formatMessage(messages.allLocales),
              icon: <TranslateIcon aria-hidden className="size-3.5" />,
            },
            ...locales.map((option) => ({
              value: option,
              label: `${formatLocaleDisplayName(intl, option)} ${option}`,
              icon: <LanguageFlag locale={option} />,
            })),
          ]}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.optionsLabel} />}>
        {(["matchCase", "wholeWord"] as const).map((option) => (
          <OptionCheckbox
            key={option}
            checked={input[option]}
            disabled={replace.isPending}
            onCheckedChange={(checked) => change({ [option]: checked })}
          >
            <FormattedMessage {...messages[option]} />
          </OptionCheckbox>
        ))}
        {isListFiltered ? (
          <OptionCheckbox
            checked={onlyFiltered}
            disabled={replace.isPending}
            onCheckedChange={(checked) => {
              setOnlyFiltered(checked);
              change({});
            }}
          >
            <FormattedMessage {...messages.onlyFiltered} />
          </OptionCheckbox>
        ) : null}
      </OptionRow>
      <Box aria-live="polite">
        {found ? (
          <Rows spacing="1u">
            <SkippedEntries markup={skippedMarkup} other={found.skipped - skippedMarkup} />
            {found.matching > 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.history} />
              </Text>
            ) : null}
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
                          {changesOf(sample, found.request.field).map(({ text, before, after }) => (
                            <Text
                              key={text}
                              size="small"
                              dir="auto"
                              lang={text === "source" ? sample.sourceLocale : sample.targetLocale}
                              breakBehavior="anywhere"
                            >
                              <RevisionDiffText
                                before={before}
                                after={after}
                                locale={
                                  text === "source" ? sample.sourceLocale : sample.targetLocale
                                }
                              />
                            </Text>
                          ))}
                        </Rows>
                      </Box>
                    );
                  })}
                </List>
              </Box>
            ) : null}
          </Rows>
        ) : null}
      </Box>
    </FormDialog>
  );
}
