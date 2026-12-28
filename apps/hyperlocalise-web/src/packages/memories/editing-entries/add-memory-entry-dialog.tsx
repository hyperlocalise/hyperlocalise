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
"use client";

import { contentLang } from "@/lib/i18n/content-language";
import { useRef } from "react";
import { KeyIcon, PlusIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogTextFrame } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { StatusMark } from "@/components/ui/status-badge";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { localeDirection } from "@/lib/i18n/locales";

import {
  MEMORY_ENTRY_STATUS_MESSAGES,
  memoryEntryEffectMessage,
} from "@/packages/memories/describing-entries/memory-entry-review";
import { memoryEntryReviewMessages } from "@/packages/memories/describing-entries/memory-entry-review.messages";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";

import { addMemoryEntryDialogMessages as messages } from "./add-memory-entry-dialog.messages";
import { PlaceholderCheck } from "./checking-placeholders/placeholder-check";
import type { NewMemoryEntry } from "./memory-entry-details";

const APPROVER_STATUSES = ["pending", "approved"] as const;
const DRAFT_ONLY = ["pending"] as const;

/** Adds one entry to a memory. */
export function AddMemoryEntryDialog({
  open,
  entry,
  onEntryChange,
  sourceLocaleOrigin,
  localeCoverage,
  canReview,
  onAdd,
  onClose,
}: {
  open: boolean;
  entry: NewMemoryEntry;
  onEntryChange: (patch: Partial<NewMemoryEntry>) => void;
  /** Where the preselected source language comes from. Null once people pick one. */
  sourceLocaleOrigin: "memory" | "project" | null;
  localeCoverage: readonly string[];
  /** Whether the entry can be saved as approved. */
  canReview: boolean;
  /** Rejects with the reason. */
  onAdd: (entry: NewMemoryEntry) => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const targetRef = useRef<HTMLTextAreaElement>(null);
  const failure = useFailureNotice();

  const addition = useAction<NewMemoryEntry>({
    onStart: failure.clear,
    run: (added) =>
      onAdd({
        sourceLocale: added.sourceLocale.trim(),
        targetLocale: added.targetLocale.trim(),
        sourceText: added.sourceText.trim(),
        targetText: added.targetText.trim(),
        key: added.key.trim(),
        reviewStatus: canReview ? added.reviewStatus : "pending",
      }),
    onDone: onClose,
    onFail: (_entry, error) => failure.show(intl.formatMessage(messages.saveEntryFailed), error),
  });

  const reviewStatus = canReview ? entry.reviewStatus : "pending";
  const reviewLabel = intl.formatMessage(memoryEntryReviewMessages.label);
  const keyLabel = intl.formatMessage(messages.keyLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen || addition.isPending) return;
        failure.clear();
        onClose();
      }}
      size="2xl"
      title={<FormattedMessage {...messages.addEntryDialogTitle} />}
      description={<FormattedMessage {...messages.addEntryDialogDescription} />}
      submitLabel={<FormattedMessage {...messages.addEntry} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      missing={[
        !entry.sourceLocale.trim() && intl.formatMessage(messages.sourceLocaleRequired),
        !entry.targetLocale.trim() && intl.formatMessage(messages.targetLocaleRequired),
      ]}
      pending={addition.isPending}
      failure={failure.notice}
      onSubmit={() => addition.start(entry)}
    >
      <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
        <FormDialogTextFrame
          heading={
            <LocaleMenu
              name={intl.formatMessage(messages.sourceLocaleLabel)}
              value={entry.sourceLocale || null}
              placeholder={intl.formatMessage(messages.sourceLocalePlaceholder)}
              locales={memoryLocaleOptions(localeCoverage)}
              allowOther
              showCaret
              onValueChange={(sourceLocale) => onEntryChange({ sourceLocale })}
            />
          }
          help={
            sourceLocaleOrigin ? (
              <FormattedMessage
                {...(sourceLocaleOrigin === "memory"
                  ? messages.sourceLocaleHint
                  : messages.sourceLocaleProjectHint)}
              />
            ) : null
          }
          label={intl.formatMessage(messages.sourceTextLabel)}
          placeholder={intl.formatMessage(messages.sourceTextLabel)}
          lang={contentLang(entry.sourceLocale)}
          dir={localeDirection(entry.sourceLocale)}
          autoFocus
          value={entry.sourceText}
          required={intl.formatMessage(messages.sourceTextRequired)}
          onValueChange={(sourceText) => onEntryChange({ sourceText })}
        />
        <FormDialogTextFrame
          heading={
            <LocaleMenu
              name={intl.formatMessage(messages.targetLocaleLabel)}
              value={entry.targetLocale || null}
              placeholder={intl.formatMessage(messages.targetLocalePlaceholder)}
              icon={<TranslateIcon />}
              locales={memoryLocaleOptions(localeCoverage)}
              allowOther
              showCaret
              onValueChange={(targetLocale) => onEntryChange({ targetLocale })}
            />
          }
          label={intl.formatMessage(messages.targetTextLabel)}
          placeholder={intl.formatMessage(messages.targetTextLabel)}
          lang={contentLang(entry.targetLocale)}
          dir={localeDirection(entry.targetLocale)}
          ref={targetRef}
          value={entry.targetText}
          required={intl.formatMessage(messages.targetTextRequired)}
          onValueChange={(targetText) => onEntryChange({ targetText })}
        />
      </Grid>
      <PlaceholderCheck
        source={entry.sourceText}
        target={entry.targetText}
        targetRef={targetRef}
        onTargetChange={(targetText) => onEntryChange({ targetText })}
      />
      <Box>
        <OptionRow
          label={reviewLabel}
          help={<FormattedMessage {...memoryEntryEffectMessage(reviewStatus)} />}
        >
          <ViewOnlyFields when={!canReview}>
            <OptionSelect
              label={reviewLabel}
              value={reviewStatus}
              options={(canReview ? APPROVER_STATUSES : DRAFT_ONLY).map((status) => ({
                value: status,
                label: intl.formatMessage(MEMORY_ENTRY_STATUS_MESSAGES[status]),
                icon: (
                  <StatusMark size="small" status={status === "approved" ? "done" : "waiting"} />
                ),
              }))}
              disabled={addition.isPending}
              onValueChange={(status) => onEntryChange({ reviewStatus: status })}
            />
          </ViewOnlyFields>
        </OptionRow>
        <OptionRow label={keyLabel} optional help={<FormattedMessage {...messages.keyHint} />}>
          <OptionInput
            label={keyLabel}
            icon={<KeyIcon />}
            width="full"
            maxLength={1000}
            value={entry.key}
            onValueChange={(key) => onEntryChange({ key })}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
